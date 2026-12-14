export function Placeholder({ title, stage }: { title: string; stage: number }) {
  return (
    <div className="page">
      <header className="page-head"><h1>{title}</h1></header>
      <p className="muted">Coming in stage {stage}.</p>
    </div>
  );
}
