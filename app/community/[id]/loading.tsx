import '../tea.css';
export default function Loading() {
  return (
    <main className="tea-page" aria-busy="true">
      <div className="tea-workspace" data-list="false">
        <aside className="tea-side">
          <h1>Trà Quán</h1>
          <div className="tea-loading" />
        </aside>
        <div role="status" className="tea-wait tea-loading">
          Đang mở cuộc trò chuyện…
        </div>
      </div>
    </main>
  );
}
