export default function CommunityLoading() {
  return (
    <main aria-busy="true" aria-label="Đang tải Cộng đồng" role="status" aria-live="polite">
      <div className="dx-subnav-wrap">
        <div className="dx-skeleton dx-skeleton-line" style={{ width: '42%', height: 40 }} />
      </div>
      <section className="dx-skeleton dx-skeleton-card" style={{ minHeight: 132, marginBottom: 20 }} />
      <div className="community-layout">
        <section className="panel" style={{ display: 'grid', gap: 12 }}>
          <div className="dx-skeleton dx-skeleton-line" style={{ width: '40%', height: 24 }} />
          <div className="dx-skeleton dx-skeleton-line" style={{ width: '65%' }} />
          <div className="dx-skeleton dx-skeleton-card" style={{ height: 68 }} />
          <div className="dx-skeleton dx-skeleton-card" style={{ height: 68 }} />
          <div className="dx-skeleton dx-skeleton-card" style={{ height: 68 }} />
        </section>
        <aside className="community-side">
          <section className="panel" style={{ display: 'grid', gap: 10 }}>
            <div className="dx-skeleton dx-skeleton-line" style={{ width: '50%', height: 22 }} />
            <div className="dx-skeleton dx-skeleton-card" style={{ height: 96 }} />
          </section>
          <section className="panel" style={{ display: 'grid', gap: 10 }}>
            <div className="dx-skeleton dx-skeleton-line" style={{ width: '45%', height: 22 }} />
            <div className="dx-skeleton dx-skeleton-card" style={{ height: 60 }} />
          </section>
        </aside>
      </div>
    </main>
  );
}
