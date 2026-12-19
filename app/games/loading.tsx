export default function GamesLoading() {
  return (
    <main aria-busy="true" aria-label="Đang tải Trung tâm trò chơi">
      <div className="dx-subnav-wrap">
        <div className="dx-skeleton dx-skeleton-line" style={{ width: '280px' }} />
      </div>
      <section className="panel dx-skeleton" style={{ display: 'grid', gap: '12px', padding: '24px' }}>
        <div className="dx-skeleton-line" style={{ width: '160px' }} />
        <div className="dx-skeleton-line" style={{ width: '48%', height: '28px' }} />
        <div className="dx-skeleton-line" style={{ width: '70%' }} />
      </section>
      <div className="game-layout">
        <div className="game-main-column">
          <section className="panel dx-skeleton" style={{ display: 'grid', gap: '14px', padding: '24px' }}>
            <div className="dx-skeleton-line" style={{ width: '36%' }} />
            <div className="dx-skeleton-card" />
            <div className="dx-skeleton-card" />
          </section>
        </div>
        <aside className="game-side-column">
          <section className="panel dx-skeleton" style={{ display: 'grid', gap: '12px', padding: '24px' }}>
            <div className="dx-skeleton-line" style={{ width: '50%' }} />
            <div className="dx-skeleton-line" />
            <div className="dx-skeleton-line" />
            <div className="dx-skeleton-line" style={{ width: '78%' }} />
          </section>
        </aside>
      </div>
    </main>
  );
}
