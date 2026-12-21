/** Where the browser saved the file(s) and how to find them on a Mac. */
export function SavedHint({ files }: { files: string[] }) {
  return (
    <div className="saved-hint">
      <div className="msg msg-ok">
        Đã lưu {files.length > 1 ? `${files.length} file` : "file"} vào thư mục <strong>Tải về (Downloads)</strong>
      </div>
      <div className="saved-path">
        {files.map((f, i) => (
          <code key={i}>~/Downloads/{f}</code>
        ))}
      </div>
      <details className="saved-help">
        <summary>Tìm file ở đâu?</summary>
        <ol>
          <li>
            Mở <strong>Finder</strong> (mặt cười xanh dưới thanh Dock) → cột bên trái bấm <strong>Tải về</strong> (Downloads).
          </li>
          <li>
            Hoặc trong Finder bấm <kbd>⌘</kbd> <kbd>⌥</kbd> <kbd>L</kbd> để mở thẳng thư mục Tải về.
          </li>
          <li>File mới nhất nằm trên cùng khi xếp theo “Ngày thêm”. Tên file = tên tài liệu.</li>
          <li>
            Nếu trình duyệt đã đổi chỗ lưu mặc định: Chrome bấm <kbd>⌘</kbd> <kbd>⇧</kbd> <kbd>J</kbd> (Safari{" "}
            <kbd>⌘</kbd> <kbd>⌥</kbd> <kbd>L</kbd>) để xem danh sách file vừa tải, bấm biểu tượng kính lúp / thư mục để mở đúng chỗ.
          </li>
          <li>Có file trùng tên, trình duyệt tự thêm “ (1)”, “ (2)” vào cuối tên.</li>
        </ol>
      </details>
    </div>
  );
}
