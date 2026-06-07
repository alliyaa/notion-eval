# notion-eval

A tool that takes a Notion page, runs it through an LLM, and scores the output.

You paste a Notion page URL, and it gives you a summary, action items, a few Q&A pairs, and then runs a second LLM pass to evaluate the quality of those outputs (relevance, completeness, hallucination risk, Q&A quality). Each eval run gets saved locally so you can look back at past results.

Built with Python/FastAPI on the backend and React/TypeScript on the frontend.

## how it works

1. The backend fetches the page content via the Notion API (tries the markdown endpoint first, falls back to block children)
2. Sends the content to Claude to generate a summary, action items, and Q&A
3. Runs a second evaluation pass that scores the outputs on four dimensions
4. Logs everything to a local JSON file
5. The frontend shows the scores with progress bars and lets you browse history

## stack

- Python, FastAPI, httpx, Anthropic SDK
- TypeScript, React, Vite, Tailwind CSS
- Notion API (2026-03-11)

## setup

You need a Notion integration token and an Anthropic API key.

To create a Notion token: go to https://www.notion.so/my-integrations, create an integration, copy the token, then share any page you want to analyze with that integration.

**Backend**

```bash
cd backend
pip install -r requirements.txt
export ANTHROPIC_API_KEY=your_key_here
uvicorn main:app --reload
```

**Frontend**

```bash
cd frontend
npm install
npm run dev
```

Then open http://localhost:5173, paste a Notion page URL and your integration token.

## project structure

```
notion-eval/
  backend/
    main.py          # FastAPI app, Notion fetching, generation, evals, logging
    requirements.txt
    eval_log.json    # created on first run, stores up to 50 eval results
  frontend/
    src/
      App.tsx        # main UI: eval form, result view, history tab
      main.tsx
      index.css
    index.html
    vite.config.ts
    tailwind.config.js
```

## notes

The token field in the UI is `type="password"` so it doesn't show on screen. The token is sent to the local backend only and never stored anywhere. If you're running this for other people, swap in your own token server-side instead of accepting it from the UI.

The eval log caps at 50 entries and stores everything locally in `eval_log.json`. Nothing is sent anywhere except the Notion and Anthropic APIs.
