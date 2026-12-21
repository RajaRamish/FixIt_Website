import { useState } from "react";
import { api, getApiError } from "../services/api.js";

export default function ImageUpload({ label, value, onChange, max = 1 }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const urls = value ? value.split("\n").filter(Boolean) : [];

  async function pick(event) {
    const input = event.target;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) return setError("Choose an image smaller than 2 MB.");
    setBusy(true);
    setError("");
    try {
      const response = await api.post("/uploads", file, { headers: { "Content-Type": file.type } });
      const url = response.data.data.url;
      onChange(max === 1 ? url : [...urls, url].join("\n"));
    } catch (requestError) {
      setError(getApiError(requestError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="form-field">
      <span>{label}</span>
      <div className="d-flex flex-wrap gap-2">
        {urls.map((url) => (
          <div key={url} className="text-center">
            <img src={url} alt="" width="96" height="96" className="rounded d-block" style={{ objectFit: "cover" }} />
            <button type="button" className="table-action" onClick={() => onChange(urls.filter((item) => item !== url).join("\n"))}>Remove</button>
          </div>
        ))}
      </div>
      {(max === 1 || urls.length < max) && (
        <input className="form-control" type="file" aria-label={label} accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={pick} />
      )}
      {busy && <small role="status">Uploading…</small>}
      {error && <small className="field-error" role="alert">{error}</small>}
    </div>
  );
}
