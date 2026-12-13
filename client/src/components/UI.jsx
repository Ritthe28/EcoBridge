import { useEffect, useId, useState } from 'react';
import { ChevronLeft, ChevronRight, CircleAlert, FileSearch, RefreshCw, Search, Upload, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, getData, messageFor } from '../api';

export const conditions = ['Working', 'Partially working', 'Damaged', 'Completely non-working'];
export const slots = ['9:00 AM – 12:00 PM', '12:00 PM – 3:00 PM', '3:00 PM – 6:00 PM'];
export const statuses = ['Pending', 'Approved', 'Assigned', 'Scheduled', 'Out for Pickup', 'Collected', 'Delivered to Recycler', 'Recycling in Progress', 'Recycled', 'Completed', 'Cancelled', 'Rejected'];
export const transactionTypes = ['Recycling Reward', 'Reward Redemption', 'Redemption Refund', 'Admin Adjustment'];
export const issueCategories = ['Pickup issue', 'Collector issue', 'Recycling issue', 'Reward issue', 'Wallet issue', 'Account issue', 'Other issue'];
export const ticketStatuses = ['Open', 'In Progress', 'Resolved', 'Closed'];
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format();
export const formatNumber = value => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 }).format(value ?? 0);
export const formatDate = value => value ? new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '—';
export const formatTime = value => value ? new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }) : '—';
export const fullAddress = address => address ? [address.address, address.landmark, address.city, address.district === address.city ? null : address.district, address.state, address.pinCode].filter(Boolean).join(', ') : '—';

export function useData(path) {
  const [result, setResult] = useState({});
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!path) return;
    let active = true;
    setResult({ path, loading: true });
    getData(path).then(data => { if (active) setResult({ path, data }); })
      .catch(error => { if (active) setResult({ path, error: messageFor(error) }); });
    return () => { active = false; };
  }, [path, version]);
  return {
    data: result.path === path ? result.data : undefined,
    error: result.path === path ? result.error : undefined,
    loading: Boolean(path && (result.path !== path || result.loading)),
    reload: () => setVersion(value => value + 1)
  };
}

export function useAction() {
  const [busy, setBusy] = useState(false);
  async function request(method, url, data, onSuccess) {
    setBusy(true);
    try {
      const response = await api.request({ method, url, data });
      toast.success(response.data.message);
      onSuccess?.(response.data.data);
    } catch (error) {
      toast.error(messageFor(error));
    } finally { setBusy(false); }
  }
  return { busy, request };
}

export function Header({ title, description, children }) {
  return <div className="page-heading"><div><h1>{title}</h1>{description && <p>{description}</p>}</div>{children && <div className="page-actions">{children}</div>}</div>;
}

export function Status({ value }) {
  const green = ['Completed', 'Recycled', 'Approved', 'approved', 'active', 'Issued', 'Resolved', 'Received', 'Registered', 'Accepted'];
  const red = ['Cancelled', 'Rejected', 'inactive', 'rejected', 'Closed'];
  const yellow = ['Pending', 'pending', 'Open', 'Pickup requested'];
  return <span className={'status ' + (green.includes(value) ? 'green' : red.includes(value) ? 'red' : yellow.includes(value) ? 'yellow' : 'blue')}>{value || '—'}</span>;
}

export function Empty({ children = 'There are no records to show.' }) {
  return <div className="empty-state"><FileSearch size={28} /><p>{children}</p></div>;
}

export function DataState({ resource, children }) {
  if (resource.loading) return <div className="empty-state" role="status"><RefreshCw size={24} className="animate-spin" /><p>Loading…</p></div>;
  if (resource.error) return <div className="error-box state-error" role="alert"><CircleAlert size={21} /><p>{resource.error}</p><button type="button" className="button button-outline" onClick={resource.reload}>Try again</button></div>;
  if (resource.data === undefined) return null;
  return typeof children === 'function' ? children(resource.data) : children;
}

export function Panel({ title, children, className = '' }) {
  return <section className={'surface app-panel ' + className}>{title && <h2>{title}</h2>}{children}</section>;
}

export function Stats({ items }) {
  return <div className="dashboard-stats">{items.map(([label, value, Icon, suffix = '']) =>
    <article key={label} className="surface dashboard-stat">
      {Icon && <span className="stat-icon"><Icon size={20} /></span>}<span>{label}</span><strong>{formatNumber(value)}{suffix}</strong>
    </article>)}</div>;
}

export function Details({ items }) {
  return <dl className="details-grid">{items.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? '—'}</dd></div>)}</dl>;
}

export function Table({ columns, items, empty }) {
  if (!items?.length) return <Empty>{empty}</Empty>;
  return <div className="table-wrap surface" tabIndex={0}><table>
    <thead><tr>{columns.map(([label]) => <th key={label} scope="col">{label}</th>)}</tr></thead>
    <tbody>{items.map(item => <tr key={item._id || item.id}>{columns.map(([label, render]) => <td key={label}>{typeof render === 'function' ? render(item) : item[render] ?? '—'}</td>)}</tr>)}</tbody>
  </table></div>;
}

export function Select({ name, label, options, blank, ...props }) {
  const labelId = useId();
  return <label><span id={labelId}>{label}</span><select name={name} aria-labelledby={labelId} {...props}>{blank && <option value="">{blank}</option>}{options.map(option => {
    const value = typeof option === 'string' ? option : option.value;
    return <option key={value} value={value}>{typeof option === 'string' ? option : option.label}</option>;
  })}</select></label>;
}

export function Input({ label, ...props }) {
  return <label>{label}<input {...props} /></label>;
}

export function Textarea({ label, ...props }) {
  return <label>{label}<textarea rows={3} {...props} /></label>;
}

export function AddressFields({ value = {} }) {
  return <div className="form-grid">
    <Input name="address" label="Street address" maxLength={300} defaultValue={value.address} required />
    <Input name="landmark" label="Landmark" defaultValue={value.landmark} />
    <Input name="state" label="State" defaultValue={value.state} required />
    <Input name="district" label="District" defaultValue={value.district} required />
    <Input name="city" label="City or village" defaultValue={value.city} required />
    <Input name="pinCode" label="PIN code" defaultValue={value.pinCode} pattern="[0-9]{6}" inputMode="numeric" required />
  </div>;
}

export function formValues(form) {
  return Object.fromEntries(new FormData(form));
}

export function addressValues(values) {
  const { address, landmark, state, district, city, pinCode } = values;
  return { address, landmark, state, district, city, pinCode };
}

function FilePreview({ file }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!file.type.startsWith('image/')) return;
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);
  return url ? <img src={url} alt={file.name} /> : <span>{file.name}</span>;
}

export function ImageUpload({ label = 'Images', selected, onChange, max = 5, existing = [], onRemoveExisting, documents = false }) {
  const accept = documents ? 'image/jpeg,image/png,image/webp,application/pdf' : 'image/jpeg,image/png,image/webp';
  function select(event) {
    const available = max - selected.length - existing.length;
    const files = [...event.target.files];
    event.target.value = '';
    if (files.length > available) { toast.error('You can attach up to ' + max + ' files.'); return; }
    if (files.some(file => !accept.split(',').includes(file.type) || file.size > 5 * 1024 * 1024)) {
      toast.error('Choose supported files no larger than 5 MB.');
      return;
    }
    onChange([...selected, ...files]);
  }
  return <div className="upload">
    <label className="upload-label"><Upload size={19} /><span>{label}<small>JPEG, PNG or WebP{documents ? ', or PDF' : ''} · up to 5 MB each</small></span><input type="file" accept={accept} multiple={max > 1} onChange={select} disabled={existing.length + selected.length >= max} /></label>
    {(existing.length > 0 || selected.length > 0) && <div className="uploads-grid">
      {existing.map((image, index) => <div className="upload-preview" key={image._id || image.url}><img src={image.url} alt={'Existing attachment ' + (index + 1)} /><button type="button" className="icon-button" onClick={() => onRemoveExisting(image)} aria-label={'Remove existing image ' + (index + 1)}><X size={14} /></button></div>)}
      {selected.map((file, index) => <div className="upload-preview" key={file.name + index}><FilePreview file={file} /><button type="button" className="icon-button" onClick={() => onChange(selected.filter((item, position) => index !== position))} aria-label={'Remove ' + file.name}><X size={14} /></button></div>)}
    </div>}
  </div>;
}

export function Pictures({ images = [] }) {
  if (!images.length) return null;
  return <div className="uploads-grid">{images.map((image, index) => <a key={image._id || image.url} href={image.url} target="_blank" rel="noreferrer"><img className="evidence-image" src={image.url} alt={'Attachment ' + (index + 1)} /></a>)}</div>;
}

export function Paginated({ endpoint, params = {}, filters = [], columns, render, empty, searchPlaceholder, initialSearch = '', refresh = 0 }) {
  const [values, setValues] = useState({});
  const [page, setPage] = useState(1);
  const [queryInput, setQueryInput] = useState(initialSearch);
  const [query, setQuery] = useState(initialSearch);
  const searchParams = new URLSearchParams({ ...params, page, ...Object.fromEntries(Object.entries(values).filter(([, value]) => value)), ...(query ? { search: query } : {}), refresh });
  const resource = useData(endpoint + '?' + searchParams);
  const updateFilter = (name, value) => { setValues(previous => ({ ...previous, [name]: value })); setPage(1); };

  return <div className="list-layout">
    {(searchPlaceholder || filters.length > 0) && <div className="surface list-filters">
      {searchPlaceholder && <form className="search-form" role="search" onSubmit={event => { event.preventDefault(); setQuery(queryInput.trim()); setPage(1); }}>
        <input type="search" aria-label={searchPlaceholder} placeholder={searchPlaceholder} value={queryInput} onChange={event => { setQueryInput(event.target.value); if (!event.target.value) { setQuery(''); setPage(1); } }} />
        <button className="icon-button" aria-label="Search"><Search size={18} /></button>
      </form>}
      {filters.map(([name, label, options]) => options ? <Select key={name} label={label} name={name} value={values[name] || ''} onChange={event => updateFilter(name, event.target.value)} blank="All" options={options} /> : <Input key={name} label={label} name={name} type={name === 'from' || name === 'to' ? 'date' : 'text'} value={values[name] || ''} onChange={event => updateFilter(name, event.target.value)} />)}
    </div>}
    <DataState resource={resource}>{data => <>
      {render ? data.items.length ? render(data.items, resource.reload) : <Empty>{empty}</Empty> : <Table columns={columns} items={data.items} empty={empty} />}
      {(data.pages > 1 || page > 1) && <div className="pagination"><button type="button" className="icon-button" disabled={page === 1} onClick={() => setPage(page - 1)} aria-label="Previous page"><ChevronLeft size={18} /></button><span>Page {page} of {data.pages} · {data.total} records</span><button type="button" className="icon-button" disabled={page >= data.pages} onClick={() => setPage(page + 1)} aria-label="Next page"><ChevronRight size={18} /></button></div>}
    </>}</DataState>
  </div>;
}
