import { useRef, useState } from 'react';
import { checkImage, imageSpecs } from '../lib/imageSpecs';

const MAX = 9;
const spec = imageSpecs.product;
const accept = 'image/png,image/jpeg,image/webp,image/gif';
const icons = {
  upload: 'M12 16V4m0 0-4.5 4.5M12 4l4.5 4.5M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3',
  star: 'm12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.9z',
  swap: 'M4 7h13l-3-3m6 13H7l3 3',
  trash: 'M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3',
  link: 'M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1',
  left: 'M15 6l-6 6 6 6',
  right: 'M9 6l6 6-6 6',
  photo: 'M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zm0 10 4.5-4.5 3.5 3.5 2.5-2.5L20 18M15.5 8.5h.01',
};
const Svg = ({ name, size = 16 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
  strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icons[name]} /></svg>;

// The product's pictures as one row of square tiles: the first is the main picture, the rest follow
// to its right. Pictures can be uploaded several at a time, dropped in, pasted as a link, reordered,
// replaced or removed, and each tile says whether its size fits.
export default function ProductImages({ image, gallery = [], onChange, upload, busy }) {
  const pictures = [image, ...gallery].filter(Boolean);
  const latest = useRef(pictures);
  latest.current = pictures;
  const [sizes, setSizes] = useState({});
  const [link, setLink] = useState('');
  const [linkOpen, setLinkOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const room = MAX - pictures.length;

  const save = (list) => {
    latest.current = list;
    onChange('image', list[0] || '');
    onChange('gallery', list.slice(1));
  };
  const move = (from, to) => {
    const list = [...pictures];
    const [item] = list.splice(from, 1);
    list.splice(to, 0, item);
    save(list);
  };
  async function add(files) {
    const chosen = [...files].filter((file) => file.type.startsWith('image/')).slice(0, MAX - latest.current.length);
    for (const file of chosen) await upload(file, (url) => save([...latest.current, url]));
  }
  const replace = (index, file) => upload(file, (url) => save(latest.current.map((old, i) => (i === index ? url : old))));
  const fits = (url) => sizes[url] && checkImage(spec, ...sizes[url]);

  return <section className="editor-card pimg" onDragOver={(event) => { if (room > 0) { event.preventDefault(); setDragging(true); } }}
    onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false); }}
    onDrop={(event) => { event.preventDefault(); setDragging(false); if (room > 0) add(event.dataTransfer.files); }} data-dragging={dragging}>
    <header className="pimg-head">
      <div><h3>Images</h3><p>The first picture is the main one. Drag pictures here or use the buttons; use the arrows to change the order.</p></div>
      <span className="pimg-count">{pictures.length} / {MAX}</span>
    </header>

    <div className="pimg-spec" role="note">
      <span className="pimg-spec-frame" aria-hidden="true">1:1</span>
      <div><strong>{spec.width} × {spec.height} px</strong><small>Square</small></div>
      <ul>
        <li>{spec.formats}</li>
        <li>Up to 3 MB, {spec.weight}</li>
        <li>White background, product fills about 80%</li>
      </ul>
    </div>

    <ul className="pimg-grid">
      {pictures.map((url, index) => {
        const fit = fits(url);
        return <li key={`${index}-${url}`} className="pimg-tile" data-main={index === 0}>
          <div className="pimg-photo">
            <img src={url} alt={index === 0 ? 'Main picture' : `Picture ${index + 1}`} loading="lazy"
              onLoad={(event) => { const { naturalWidth: w, naturalHeight: h } = event.currentTarget; setSizes((old) => ({ ...old, [url]: [w, h] })); }} />
            {index === 0 ? <span className="pimg-badge">Main</span> : <span className="pimg-badge pimg-badge-plain">{index + 1}</span>}
            <div className="pimg-actions">
              {index > 0 && <button type="button" title="Make main picture" aria-label={`Make picture ${index + 1} the main picture`} disabled={busy} onClick={() => move(index, 0)}><Svg name="star" /></button>}
              <label title="Replace picture" aria-label={`Replace picture ${index + 1}`} className="pimg-icon-btn">
                <Svg name="swap" />
                <input type="file" accept={accept} hidden disabled={busy} onChange={(event) => { const file = event.target.files[0]; event.target.value = ''; if (file) replace(index, file); }} />
              </label>
              <button type="button" title="Remove picture" aria-label={`Remove picture ${index + 1}`} disabled={busy} className="pimg-danger" onClick={() => save(pictures.filter((_, i) => i !== index))}><Svg name="trash" /></button>
            </div>
          </div>
          <div className="pimg-foot">
            {fit ? <span className="pimg-fit" data-ok={fit.ok} title={fit.text}>{fit.ok ? '✓' : '!'} {sizes[url][0]} × {sizes[url][1]}</span> : <span className="pimg-fit">…</span>}
            <span className="pimg-move">
              <button type="button" aria-label={`Move picture ${index + 1} left`} disabled={busy || index === 0} onClick={() => move(index, index - 1)}><Svg name="left" size={14} /></button>
              <button type="button" aria-label={`Move picture ${index + 1} right`} disabled={busy || index === pictures.length - 1} onClick={() => move(index, index + 1)}><Svg name="right" size={14} /></button>
            </span>
          </div>
        </li>;
      })}
      {room > 0 && <li className="pimg-add">
        <label aria-disabled={busy}>
          <span className="pimg-add-icon"><Svg name={busy ? 'photo' : 'upload'} size={22} /></span>
          <strong>{busy ? 'Uploading…' : pictures.length ? 'Add pictures' : 'Upload pictures'}</strong>
          <small>Click or drop files · {room} left</small>
          <input type="file" accept={accept} multiple hidden disabled={busy} aria-label="Upload product pictures"
            onChange={(event) => { const files = [...event.target.files]; event.target.value = ''; add(files); }} />
        </label>
        <button type="button" className="pimg-link-btn" onClick={() => setLinkOpen((open) => !open)}><Svg name="link" size={14} /> Add from link</button>
      </li>}
    </ul>

    {linkOpen && room > 0 && <form className="pimg-link" onSubmit={(event) => {
      event.preventDefault();
      const value = link.trim();
      if (!value.startsWith('https://')) return;
      save([...pictures, value]);
      setLink('');
      setLinkOpen(false);
    }}>
      <input type="url" required pattern="https://.*" placeholder="https://… picture link" aria-label="Picture link" value={link} onChange={(event) => setLink(event.target.value)} autoFocus />
      <button className="btn btn-primary btn-sm" disabled={!link.trim().startsWith('https://')}>Add</button>
      <button type="button" className="btn btn-sm" onClick={() => setLinkOpen(false)}>Cancel</button>
    </form>}
    {pictures.some((url) => fits(url) && !fits(url).ok) && <p className="pimg-warn">Pictures marked ! are not {spec.width} × {spec.height} px square, so they may be cut or look blurry. Hover them for details.</p>}
  </section>;
}
