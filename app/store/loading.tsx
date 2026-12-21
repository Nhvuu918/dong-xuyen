export default function StoreLoading() {
  return (
    <main aria-busy="true" aria-label="Đang tải Cửa hàng Đông Xuyên">
      <div className="dx-subnav-wrap">
        <div className="dx-skeleton dx-skeleton-line" style={{ width: 'min(320px, 100%)' }} />
      </div>
      <section className="panel store-hero dx-skeleton" style={{ display: 'grid', gap: '12px', padding: '24px' }}>
        <div className="dx-skeleton-line" style={{ width: '160px' }} />
        <div className="dx-skeleton-line" style={{ width: '44%', height: '28px' }} />
        <div className="dx-skeleton-line" style={{ width: '72%' }} />
      </section>
      <div className="store-layout">
        <section className="panel dx-skeleton" style={{ display: 'grid', gap: '14px', padding: '24px' }}>
          <div className="dx-skeleton-line" style={{ width: '35%' }} />
          <div className="store-grid">
            <div className="dx-skeleton-card" />
            <div className="dx-skeleton-card" />
            <div className="dx-skeleton-card" />
          </div>
        </section>
        <aside className="panel store-cart dx-skeleton" style={{ display: 'grid', gap: '12px', padding: '24px' }}>
          <div className="dx-skeleton-line" style={{ width: '52%' }} />
          <div className="dx-skeleton-line" />
          <div className="dx-skeleton-line" style={{ width: '80%' }} />
        </aside>
      </div>
    </main>
  );
}
