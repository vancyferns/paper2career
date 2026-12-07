export default function Review() {
  return (
    <div className="card narrow">
      <h1>Automated publishing enabled</h1>
      <p className="muted">
        Paper2Career now publishes extracted newspaper vacancies automatically via daily static exports with zero database reads.
      </p>
      <div style={{ display: 'flex', gap: '10px', marginTop: '14px', flexWrap: 'wrap' }}>
        <a className="btn primary" href="#/">Browse jobs</a>
        <a className="btn" href="#/runs">View ingestion runs</a>
      </div>
    </div>
  );
}
