export type AdventureRating = { scores:number[]; comment:string; storyUpdatedAt:string; ratedAt:string };
export type AdventureProgress = { count:number; totals:number[]; comment:string };

/** Ignore malformed legacy data; a score is an estimate, not a validated ability measure. */
export function adventureProgress(input: unknown):AdventureProgress {
  const entries = input && typeof input === 'object' && !Array.isArray(input) ? Object.values(input as Record<string,unknown>) : [];
  const ratings = entries.filter((entry):entry is AdventureRating => {
    const r=entry as Partial<AdventureRating> | null;
    return !!r && Array.isArray(r.scores) && r.scores.length===5 && r.scores.every(n=>Number.isInteger(n)&&n>=1&&n<=5) && typeof r.comment==='string' && typeof r.ratedAt==='string';
  });
  ratings.sort((a,b)=>b.ratedAt.localeCompare(a.ratedAt));
  return {count:ratings.length,totals:Array.from({length:5},(_,i)=>ratings.reduce((sum,r)=>sum+r.scores[i],0)),comment:ratings[0]?.comment || ''};
}
