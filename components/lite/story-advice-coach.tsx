'use client';
export default function WritingCoach({message,busy,disabled,onAsk}:{message:string;busy:boolean;disabled?:boolean;onAsk:()=>void}) {
  const showingAdvice=!!message&&!busy;
  return <div className={`story-advice-shelf ${showingAdvice?'has-advice':''} ${busy?'is-thinking':''}`}>
    {showingAdvice&&<div className="story-advice-message" role="status">{message}</div>}
    <div className="story-advice-bear-position">
      <button type="button" className="story-advice-bear" onClick={onAsk} disabled={busy||disabled} aria-label="Ask CAgent for Advice" aria-busy={busy} aria-describedby="story-advice-status">
        <span className="story-advice-images"><img className="story-advice-rest" src="/cagent-board.webp" alt=""/><img className="story-advice-think" src="/cagent-thinking.webp" alt=""/></span>
        <span className="story-advice-question" aria-hidden="true">?</span>
        <span className="story-advice-tooltip" aria-hidden="true">Ask CAgent for Advice</span>
      </button>
    </div>
    <span id="story-advice-status" className="story-advice-status" role="status">{busy?'Cagent is thinking…':''}</span>
  </div>;
}
