import { useState, useEffect } from 'react'
import axios from 'axios'

interface QA {
  q: string
  a: string
}

interface EvalScore {
  score: number
  reason: string
}

interface EvalResult {
  id: string
  generation: {
    summary: string
    action_items: string[]
    qa: QA[]
  }
  evals: {
    relevance: EvalScore
    completeness: EvalScore
    hallucination_risk: EvalScore
    qa_quality: EvalScore
  }
}

interface HistoryEntry extends EvalResult {
  page_id: string
  timestamp: string
}

function ScoreBar({ label, score, reason }: { label: string; score: number; reason: string }) {
  const color =
    score >= 8 ? 'bg-green-500' : score >= 5 ? 'bg-yellow-400' : 'bg-red-400'

  return (
    <div className="mb-3">
      <div className="flex items-center justify-between mb-1">
        <span className="text-sm font-medium text-gray-700">{label}</span>
        <span className="text-sm font-semibold text-gray-900">{score}/10</span>
      </div>
      <div className="w-full bg-gray-200 rounded-full h-2 mb-1">
        <div
          className={`h-2 rounded-full ${color} transition-all duration-500`}
          style={{ width: `${score * 10}%` }}
        />
      </div>
      <p className="text-xs text-gray-500">{reason}</p>
    </div>
  )
}

function ResultView({ result }: { result: EvalResult }) {
  const { generation, evals } = result
  const avgScore = Math.round(
    (evals.relevance.score + evals.completeness.score + evals.hallucination_risk.score + evals.qa_quality.score) / 4
  )

  return (
    <div className="space-y-6 mt-6">
      <div className="flex items-center gap-3">
        <div
          className={`text-3xl font-bold ${
            avgScore >= 8 ? 'text-green-600' : avgScore >= 5 ? 'text-yellow-500' : 'text-red-500'
          }`}
        >
          {avgScore}/10
        </div>
        <div className="text-sm text-gray-500">overall eval score</div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3">Summary</h2>
          <p className="text-gray-800 text-sm leading-relaxed">{generation.summary}</p>
        </div>

        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3">Action Items</h2>
          {generation.action_items.length === 0 || generation.action_items[0] === 'None found.' ? (
            <p className="text-gray-400 text-sm">None found</p>
          ) : (
            <ul className="space-y-2">
              {generation.action_items.map((item, i) => (
                <li key={i} className="flex gap-2 text-sm text-gray-800">
                  <span className="text-gray-400 mt-0.5">-</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-white rounded-xl border border-gray-200 p-5 md:col-span-2">
          <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3">Q&A</h2>
          <div className="space-y-4">
            {generation.qa.map((pair, i) => (
              <div key={i}>
                <p className="text-sm font-medium text-gray-800 mb-1">Q: {pair.q}</p>
                <p className="text-sm text-gray-600">A: {pair.a}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-gray-200 p-5 md:col-span-2">
          <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-4">Eval Breakdown</h2>
          <ScoreBar label="Relevance" score={evals.relevance.score} reason={evals.relevance.reason} />
          <ScoreBar label="Completeness" score={evals.completeness.score} reason={evals.completeness.reason} />
          <ScoreBar
            label="Hallucination Risk"
            score={evals.hallucination_risk.score}
            reason={evals.hallucination_risk.reason}
          />
          <ScoreBar label="Q&A Quality" score={evals.qa_quality.score} reason={evals.qa_quality.reason} />
        </div>
      </div>
    </div>
  )
}

export default function App() {
  const [pageUrl, setPageUrl] = useState('')
  const [token, setToken] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<EvalResult | null>(null)
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [tab, setTab] = useState<'eval' | 'history'>('eval')

  const fetchHistory = async () => {
    try {
      const res = await axios.get('/history')
      setHistory(res.data)
    } catch {
      // silent
    }
  }

  useEffect(() => {
    fetchHistory()
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!pageUrl.trim() || !token.trim()) return
    setLoading(true)
    setError('')
    setResult(null)
    try {
      const res = await axios.post('/eval', { page_url: pageUrl, notion_token: token })
      setResult(res.data)
      fetchHistory()
    } catch (err: unknown) {
      const msg =
        axios.isAxiosError(err) && err.response?.data?.detail
          ? err.response.data.detail
          : 'Something went wrong. Check your page URL and token.'
      setError(msg)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen">
      <div className="max-w-3xl mx-auto px-4 py-12">
        <div className="mb-8">
          <h1 className="text-2xl font-semibold text-gray-900 mb-1">Notion Page Evaluator</h1>
          <p className="text-gray-500 text-sm">
            Paste a Notion page URL to get a summary, action items, Q&A, and eval scores.
          </p>
        </div>

        <div className="flex gap-4 mb-6 border-b border-gray-200">
          {(['eval', 'history'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`pb-2 text-sm font-medium border-b-2 transition-colors ${
                tab === t
                  ? 'border-gray-900 text-gray-900'
                  : 'border-transparent text-gray-400 hover:text-gray-600'
              }`}
            >
              {t === 'eval' ? 'Run Eval' : 'History'}
            </button>
          ))}
        </div>

        {tab === 'eval' && (
          <>
            <form onSubmit={handleSubmit} className="space-y-3">
              <input
                type="text"
                placeholder="Notion page URL"
                value={pageUrl}
                onChange={(e) => setPageUrl(e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-gray-300 bg-white"
              />
              <input
                type="password"
                placeholder="Notion integration token (stays in your browser)"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-gray-300 bg-white"
              />
              <button
                type="submit"
                disabled={loading || !pageUrl.trim() || !token.trim()}
                className="w-full bg-gray-900 text-white rounded-lg px-4 py-2.5 text-sm font-medium hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                {loading ? 'Running...' : 'Run Eval'}
              </button>
            </form>

            {error && (
              <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                {error}
              </div>
            )}

            {result && <ResultView result={result} />}
          </>
        )}

        {tab === 'history' && (
          <div className="space-y-3">
            {history.length === 0 ? (
              <p className="text-sm text-gray-400">No evals run yet.</p>
            ) : (
              history.map((entry) => {
                const avg = Math.round(
                  (entry.evals.relevance.score +
                    entry.evals.completeness.score +
                    entry.evals.hallucination_risk.score +
                    entry.evals.qa_quality.score) /
                    4
                )
                return (
                  <button
                    key={entry.id}
                    onClick={() => {
                      setResult(entry)
                      setTab('eval')
                    }}
                    className="w-full text-left bg-white border border-gray-200 rounded-xl p-4 hover:border-gray-400 transition-colors"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium text-gray-800">Page: {entry.page_id.slice(0, 8)}...</p>
                        <p className="text-xs text-gray-400 mt-0.5">
                          {new Date(entry.timestamp).toLocaleString()}
                        </p>
                      </div>
                      <div
                        className={`text-lg font-bold ${
                          avg >= 8 ? 'text-green-600' : avg >= 5 ? 'text-yellow-500' : 'text-red-500'
                        }`}
                      >
                        {avg}/10
                      </div>
                    </div>
                    <p className="text-xs text-gray-500 mt-2 line-clamp-2">{entry.generation.summary}</p>
                  </button>
                )
              })
            )}
          </div>
        )}
      </div>
    </div>
  )
}
