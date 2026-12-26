"use client";
export default function Recovery({ retry }: { retry: () => void }) {
  return (
    <main className="wrap stack" role="alert">
      <h1>Something went wrong</h1>
      <p>
        If you were checking out, check Orders before placing another order.
      </p>
      <div className="row">
        <button className="btn solid" onClick={() => retry()}>
          Try again
        </button>
        <button className="link" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    </main>
  );
}
