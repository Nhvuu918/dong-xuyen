export default function StudioLoading() {
  return (
    <main aria-busy="true" aria-label="Đang tải Đông Xuyên Studio" role="status" aria-live="polite">
      <div className="dx-subnav-wrap">
        <div className="dx-skeleton dx-skeleton-line" style={{ width: '240px', height: 20 }} />
        <div className="dx-skeleton dx-skeleton-line" style={{ width: '78%', height: 44 }} />
      </div>
      <section className="panel dx-skeleton" style={{ display: 'grid', gap: 14 }}>
        <div className="dx-skeleton-line is-short" style={{ height: 28 }} />
        <div className="dx-skeleton-line is-medium" />
        <div className="dx-skeleton-card" />
        <div className="dx-skeleton-card" />
      </section>
    </main>
  );
}
