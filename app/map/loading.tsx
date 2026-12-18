export default function MapLoading() {
  return (
    <main aria-busy="true" aria-label="Đang tải Sơn Hà Đồ">
      <div className="dx-subnav-wrap">
        <div className="dx-skeleton dx-skeleton-line" style={{ width: '260px' }} />
      </div>
      <section className="panel map-hero dx-skeleton" style={{ display: 'grid', gap: '12px', padding: '24px' }}>
        <div className="dx-skeleton-line" style={{ width: '180px' }} />
        <div className="dx-skeleton-line" style={{ width: '46%', height: '28px' }} />
        <div className="dx-skeleton-line" style={{ width: '68%' }} />
      </section>
      <section className="map-section">
        <div className="map-explorer">
          <div className="panel dx-skeleton dx-skeleton-card" style={{ minHeight: '340px' }} />
          <div className="panel dx-skeleton" style={{ display: 'grid', gap: '12px', padding: '20px' }}>
            <div className="dx-skeleton-line" style={{ width: '60%' }} />
            <div className="dx-skeleton-card" />
            <div className="dx-skeleton-card" />
          </div>
        </div>
      </section>
    </main>
  );
}
