import { useState } from 'react'
import { BookOpen, Link as LinkIcon, Network, ShieldCheck } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { topics, type Topic } from './vehicleKnowledge'

function TopicContent({ topic }: { topic: Topic }) {
  return <div className="fact-grid">{topic.facts.map((fact, index) => <article className="fact-item" key={fact.heading}><span className="fact-index">{String(index + 1).padStart(2, '0')}</span><div><h2>{fact.heading}</h2><p>{fact.body}</p></div></article>)}</div>
}

export function VehicleKnowledgeBase() {
  const { topicId = 'versions' } = useParams()
  const topic = topics.find((item) => item.id === topicId)
  if (!topic) return <section className="page"><h1>Topic not found</h1><Link to="/knowledge/versions">Protocol versions</Link></section>
  return <section className="page knowledge-page">
    <header className="page-heading"><p className="eyebrow">KNOWLEDGE BASE / CHAPTER 06</p><h1>{topic.title}</h1><p>{topic.subtitle}</p></header>
    <nav className="knowledge-tabs" aria-label="Knowledge Base topics">{topics.map((item) => <Link className={item.id === topic.id ? 'selected' : ''} key={item.id} to={`/knowledge/${item.id}`}>{item.title}</Link>)}</nav>
    {topic.id === 'versions' && <div className="about-banner vehicle-about"><div><p className="eyebrow">CONNECTED VEHICLE SERVICE HUB</p><h2>Negotiate the contract.<br /><em>Then inspect the capabilities.</em></h2><p>Keep protocol overlap, available features, workspace policy and live session evidence distinct.</p></div><div className="vehicle-signal-art" aria-label="Versioned service systems connected to a vehicle"><span className="signal-node node-one">MCP v</span><span className="signal-node node-two">TOOLS</span><span className="signal-node node-three">ECU</span><div className="signal-track" /></div></div>}
    {topic.id === 'compatibility' && <div className="callout"><ShieldCheck size={20} /><p><strong>Compatibility is multidimensional.</strong> A shared protocol version does not prove that the server exposes the capabilities required by a workflow.</p></div>}
    {topic.id === 'discovery' && <div className="workflow-infographic">{['Initialize session', 'Discover tools/resources/prompts', 'Validate schemas and policy'].map((step, index) => <div className="workflow-step" key={step}><span>0{index + 1}</span><strong>{step}</strong><small>{index === 0 ? 'Official SDK handshake' : 'Scoped server metadata'}</small></div>)}<div className="workflow-output"><Network size={18} /><strong>Approved capability set</strong><span>Host policy remains authoritative</span></div></div>}
    {topic.id === 'rollout' && <div className="glossary-banner"><BookOpen size={23} /><div><strong>Compatibility evidence, not certification</strong><p>This deterministic lab is synthetic and does not claim formal MCP conformance or certification.</p></div></div>}
    <TopicContent topic={topic} />
    <article className="source-boundary"><h2>Implementation ownership</h2><p><code>compatibility.py</code> compares declared version and capability sets; <code>vehicle_adapter.py</code> performs the live SDK session; <code>vehicle_mcp.py</code> owns domain capabilities.</p><Link to="/compatibility">Open compatibility desk</Link><Link to="/history"><LinkIcon size={15} />Open request history</Link></article>
    <Link className="quiz-cta" to="/quiz">Check My Understanding <span>7 questions for this topic</span></Link>
  </section>
}

export function VehicleQuiz() {
  const [topicId, setTopicId] = useState(topics[0].id)
  const [answers, setAnswers] = useState<Record<string, number>>({})
  const [graded, setGraded] = useState(false)
  const topic = topics.find((item) => item.id === topicId) ?? topics[0]
  const score = topic.quiz.filter((item) => answers[item.id] === item.answer).length
  return <section className="page quiz-page"><header className="page-heading"><p className="eyebrow">7 TOPICS / 49 QUESTIONS</p><h1>Check My Understanding</h1><p>Seven authored questions per topic. Review each explanation after grading.</p></header>
    <div className="topic-picker" role="group" aria-label="Quiz topic">{topics.map((item) => <button type="button" className={topicId === item.id ? 'selected' : ''} aria-pressed={topicId === item.id} key={item.id} onClick={() => { setTopicId(item.id); setAnswers({}); setGraded(false) }}>{item.title}<small>7 questions</small></button>)}</div>
    <form onSubmit={(event) => { event.preventDefault(); setGraded(true) }}>{graded && <div className="score-banner" role="status">Score: {score} / {topic.quiz.length}. Review each explanation.</div>}{topic.quiz.map((item, index) => <fieldset className="quiz-question" key={item.id}><legend><span>Q{index + 1}</span>{item.prompt}</legend>{item.options.map((option, optionIndex) => <label className={`quiz-option ${graded && optionIndex === item.answer ? 'correct' : ''}`} key={`${item.id}-${optionIndex}`}><input type="radio" name={item.id} required disabled={graded} checked={answers[item.id] === optionIndex} onChange={() => setAnswers((current) => ({ ...current, [item.id]: optionIndex }))} />{option}</label>)}{graded && <p className="quiz-explanation">{item.explanation}</p>}</fieldset>)}{!graded ? <button className="primary-button" disabled={Object.keys(answers).length !== topic.quiz.length}>Check answers</button> : <button type="button" className="quiet-button" onClick={() => { setAnswers({}); setGraded(false) }}>Reset questions</button>}</form>
  </section>
}
