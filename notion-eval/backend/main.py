import os
import json
import time
import hashlib
from datetime import datetime
from pathlib import Path
from typing import Optional
import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import anthropic

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

NOTION_VERSION = "2026-03-11"
EVAL_LOG = Path("eval_log.json")

client = anthropic.Anthropic(api_key=os.environ.get("ANTHROPIC_API_KEY"))


class EvalRequest(BaseModel):
    page_url: str
    notion_token: str


def extract_page_id(url: str) -> str:
    # handles https://notion.so/Page-Title-abc123def456 and bare IDs
    url = url.strip().rstrip("/")
    part = url.split("/")[-1].split("?")[0]
    raw = part.split("-")[-1].replace("-", "")
    if len(raw) == 32:
        return f"{raw[:8]}-{raw[8:12]}-{raw[12:16]}-{raw[16:20]}-{raw[20:]}"
    return part


async def fetch_notion_page(page_id: str, token: str) -> str:
    headers = {
        "Authorization": f"Bearer {token}",
        "Notion-Version": NOTION_VERSION,
    }
    async with httpx.AsyncClient(timeout=30) as hc:
        # try markdown endpoint first
        r = await hc.get(
            f"https://api.notion.com/v1/pages/{page_id}/markdown",
            headers=headers,
        )
        if r.status_code == 200:
            data = r.json()
            return data.get("markdown", "")

        # fallback: blocks
        r = await hc.get(
            f"https://api.notion.com/v1/blocks/{page_id}/children?page_size=100",
            headers=headers,
        )
        if r.status_code != 200:
            raise HTTPException(status_code=r.status_code, detail=r.text)

        blocks = r.json().get("results", [])
        lines = []
        for b in blocks:
            bt = b.get("type", "")
            content = b.get(bt, {})
            rich = content.get("rich_text", [])
            text = "".join(t.get("plain_text", "") for t in rich)
            if text:
                lines.append(text)
        return "\n".join(lines)


def run_generation(content: str) -> dict:
    prompt = f"""You are analyzing a Notion page. Given the content below, produce three things:
1. A concise summary (3-5 sentences max)
2. A list of action items (things that need to be done, decisions pending, or follow-ups mentioned). If none, say "None found."
3. Three Q&A pairs that someone reading this page might ask

Format your response as JSON with keys: "summary", "action_items" (list of strings), "qa" (list of objects with "q" and "a" keys).
Return only valid JSON, nothing else.

Page content:
{content[:6000]}"""

    msg = client.messages.create(
        model="claude-sonnet-4-20250514",
        max_tokens=1000,
        messages=[{"role": "user", "content": prompt}],
    )
    raw = msg.content[0].text.strip()
    raw = raw.replace("```json", "").replace("```", "").strip()
    return json.loads(raw)


def run_evals(content: str, generation: dict) -> dict:
    prompt = f"""You are an evaluation system. Score the following AI-generated analysis of a document.

Original content (truncated):
{content[:3000]}

Generated summary:
{generation.get("summary", "")}

Generated action items:
{json.dumps(generation.get("action_items", []))}

Generated Q&A:
{json.dumps(generation.get("qa", []))}

Score each of the following on a scale of 1-10 and give a one-sentence reason:
1. relevance: does the summary accurately reflect the document?
2. completeness: are important points and action items covered?
3. hallucination_risk: does anything in the output seem fabricated or unsupported by the source? (10 = no hallucination risk, 1 = high risk)
4. qa_quality: are the Q&A pairs useful and grounded?

Return only valid JSON with keys: "relevance", "completeness", "hallucination_risk", "qa_quality".
Each key maps to an object with "score" (int 1-10) and "reason" (string).
Nothing else."""

    msg = client.messages.create(
        model="claude-sonnet-4-20250514",
        max_tokens=1000,
        messages=[{"role": "user", "content": prompt}],
    )
    raw = msg.content[0].text.strip()
    raw = raw.replace("```json", "").replace("```", "").strip()
    return json.loads(raw)


def log_result(page_id: str, generation: dict, evals: dict):
    history = []
    if EVAL_LOG.exists():
        try:
            history = json.loads(EVAL_LOG.read_text())
        except Exception:
            history = []
    entry = {
        "id": hashlib.md5(f"{page_id}{time.time()}".encode()).hexdigest()[:8],
        "page_id": page_id,
        "timestamp": datetime.utcnow().isoformat(),
        "generation": generation,
        "evals": evals,
    }
    history.insert(0, entry)
    history = history[:50]  # keep last 50
    EVAL_LOG.write_text(json.dumps(history, indent=2))
    return entry["id"]


@app.post("/eval")
async def evaluate(req: EvalRequest):
    page_id = extract_page_id(req.page_url)
    content = await fetch_notion_page(page_id, req.notion_token)
    if not content.strip():
        raise HTTPException(status_code=400, detail="Page appears to be empty or inaccessible.")
    generation = run_generation(content)
    evals = run_evals(content, generation)
    entry_id = log_result(page_id, generation, evals)
    return {"id": entry_id, "generation": generation, "evals": evals}


@app.get("/history")
def get_history():
    if not EVAL_LOG.exists():
        return []
    try:
        return json.loads(EVAL_LOG.read_text())
    except Exception:
        return []


@app.get("/health")
def health():
    return {"ok": True}
