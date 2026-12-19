export default function NotificationsLoading() {
  return (
    <main aria-busy="true" aria-label="Đang tải Thông báo" role="status" aria-live="polite">
      <div className="dx-subnav-wrap">
        <div className="dx-skeleton dx-skeleton-line" style={{ width: '48%', height: 40 }} />
      </div>
      <section className="dx-skeleton dx-skeleton-card" style={{ minHeight: 140, marginBottom: 20 }} />
      <section className="panel notification-panel" style={{ display: 'grid', gap: 14 }}>
        <div className="dx-skeleton dx-skeleton-line" style={{ width: '36%', height: 24 }} />
        <div className="dx-skeleton dx-skeleton-line" style={{ width: '100%', height: 44 }} />
        <div className="dx-skeleton dx-skeleton-card" style={{ height: 84 }} />
        <div className="dx-skeleton dx-skeleton-card" style={{ height: 84 }} />
        <div className="dx-skeleton dx-skeleton-card" style={{ height: 84 }} />
      </section>
    </main>
  );
}
