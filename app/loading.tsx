export default function Loading() {
  return (
    <main className="dx-state" role="status" aria-live="polite">
      <img src="/pear-blossom.svg" alt="" width={90} height={90} decoding="async" />
      <h1>Đang tải nội dung…</h1>
      <p>Đông Xuyên đang chuẩn bị không gian của bạn.</p>
      <div className="dx-loading-track" aria-hidden="true">
        <span />
      </div>
    </main>
  );
}
