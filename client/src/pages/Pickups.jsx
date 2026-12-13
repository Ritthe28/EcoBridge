import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CalendarDays, Camera, Download, RefreshCw, Search, Truck } from 'lucide-react';
import toast from 'react-hot-toast';
import { getData, messageFor } from '../api';
import { conditions, DataState, Details, formatDate, formatNumber, formatTime, formValues, fullAddress, Header, ImageUpload, Input, Paginated, Panel, Pictures, Select, slots, Status, statuses, Table, Textarea, today, useAction, useData } from '../components/UI';
import { StatusHistory, TrackingTimeline } from '../components/TrackingTimeline';
import { useApp } from '../context/AppContext';

const editableStatuses = ['Pending', 'Approved', 'Assigned', 'Scheduled'];
const failureReasons = ['Customer unavailable', 'Incorrect address', 'Waste not available', 'Unsafe or unacceptable waste', 'Other reason'];

export function PickupTable({ items, role, compact = false }) {
  return <Table items={items} columns={pickupColumns(role, compact)} empty="No pickups yet." />;
}

function pickupColumns(role, compact = false) {
  return [
    ['Tracking ID', pickup => <Link to={'/app/' + role + '/pickups/' + pickup._id} className="text-link">{pickup.trackingId}</Link>],
    ...(role !== 'customer' && !compact ? [
      ['Customer', 'customerName'], ['Contact', pickup => <a className="text-link" href={'tel:' + pickup.contactNumber}>{pickup.contactNumber}</a>],
      ['Pickup address', pickup => fullAddress(pickup.pickupAddress)],
      ['Waste', pickup => pickup.wasteIds?.length ? pickup.wasteIds.map(item => item.categoryId?.name || item.productName).join(', ') : '—'],
      ['Items', pickup => pickup.wasteIds?.reduce((total, item) => total + item.quantity, 0)],
      ['Est. weight', pickup => formatNumber(pickup.wasteIds?.reduce((total, item) => total + item.estimatedWeight, 0)) + ' kg']
    ] : []),
    ['Date', pickup => formatDate(pickup.scheduledDate || pickup.preferredDate)],
    ...(!compact ? [['Time slot', 'preferredTime']] : []),
    ['Status', pickup => <><Status value={pickup.status} />{pickup.issue?.reason && <div className="small-note">Failed attempt</div>}</>]
  ];
}

export function PickupList({ title = 'My Pickups', section, track = false, assign = false }) {
  const { user } = useApp();
  const role = user.role;
  const endpoints = { customer: '/pickups/my-pickups', collector: '/collector/pickups', recycler: '/recycler/incoming', admin: '/admin/pickups' };
  const params = assign ? { status: 'Approved' } : section ? { section } : {};
  return <>
    <Header title={title} description={track ? 'Search by tracking ID and open a pickup to view its full timeline.' : 'Review pickup schedules, items and current status.'}>
      {role === 'customer' && <Link to="/app/customer/schedule" className="button button-primary"><CalendarDays size={16} /> Schedule Pickup</Link>}
    </Header>
    <Paginated endpoint={endpoints[role]} params={params} searchPlaceholder="Search tracking ID, pickup or name" filters={[
      ...(!section && !assign ? [['status', 'Status', statuses]] : []),
      ...(role === 'admin' ? [['failed', 'Failed pickups', [{ value: 'true', label: 'Failed attempts' }]]] : []),
      ['from', 'From'], ['to', 'To'], ['location', 'Location']
    ]} columns={pickupColumns(role)} empty="No pickups match your search." />
  </>;
}

function PickupQr({ pickup, role }) {
  const resource = useData('/pickups/' + pickup._id + '/qr-code');
  return <Panel title="Pickup QR code"><DataState resource={resource}>{data => <div className="qr-panel">
    <img width={155} height={155} src={data.qrCode} alt={'QR code for ' + pickup.trackingId} />
    <strong>{pickup.trackingId}</strong>
    {['customer', 'collector'].includes(role) && <a className="button button-outline" href={data.qrCode} download={pickup.trackingId + '.png'}><Download size={16} /> Download QR code</a>}
  </div>}</DataState></Panel>;
}

export function PickupDetails() {
  const { id } = useParams();
  const { user } = useApp();
  const resource = useData('/pickups/' + id);
  const role = user.role;
  return <DataState resource={resource}>{pickup => <>
    <Header title={pickup.trackingId} description={'Pickup ID ' + pickup._id}>
      <Link className="button button-outline" to={'/app/' + role + '/' + (role === 'recycler' ? 'incoming' : 'pickups')}>Back to pickups</Link>
      <button className="button button-outline" type="button" onClick={resource.reload}><RefreshCw size={16} /> Refresh</button>
    </Header>
    <div className="dashboard-grid pickup-grid">
      <Panel title="Pickup details"><Details items={[
        ['Status', <Status value={pickup.status} />], ['Customer', pickup.customerName],
        ['Phone', <a className="text-link" href={'tel:' + pickup.contactNumber}>{pickup.contactNumber}</a>],
        ['Pickup address', fullAddress(pickup.pickupAddress)],
        ['Preferred date', formatDate(pickup.preferredDate)], ['Time slot', pickup.preferredTime],
        ['Scheduled date', formatDate(pickup.scheduledDate)], ['Collector', pickup.collectorId ? <a className="text-link" href={'tel:' + pickup.collectorId.mobile}>{pickup.collectorId.name} · {pickup.collectorId.mobile}</a> : 'Awaiting assignment'],
        ['Recycling centre', pickup.recyclingCentreId?.name || 'Awaiting assignment'], ['Centre address', fullAddress(pickup.recyclingCentreId?.address)], ['Collected', formatTime(pickup.collectedAt)],
        ['Recycling completed', formatTime(pickup.completedAt)], ['Instructions', pickup.remarks || '—'],
        ['Cancellation or rejection reason', pickup.cancellationReason || '—']
      ]} />{pickup.issue?.reason && <p className="error-box">Failed attempt on {formatDate(pickup.issue.date)}. {pickup.issue.reason}. {pickup.issue.remarks}</p>}
      <Pictures images={pickup.collectionProof} />
      </Panel>
      <PickupQr pickup={pickup} role={role} />
    </div>
    <Panel title="Waste items"><Table items={pickup.wasteIds} columns={[
      ['Item', item => ['admin', 'customer'].includes(role) ? <Link className="text-link" to={'/app/' + role + '/waste/' + item._id}>{item.productName}</Link> : item.productName],
      ['Category', item => item.categoryId?.name], ['Quantity', 'quantity'], ['Condition', 'condition'], ['Estimated weight', item => formatNumber(item.estimatedWeight) + ' kg'],
      ['Registration images', item => <Pictures images={item.images} />],
      ['Verified weight', item => item.verifiedWeight === undefined ? '—' : formatNumber(item.verifiedWeight) + ' kg'], ['Status', item => <Status value={item.status} />],
      ['Recycled weight', item => item.recycledWeight === undefined ? '—' : formatNumber(item.recycledWeight) + ' kg'],
      ['Proof', item => <Pictures images={item.collectionProof} />]
    ]} /></Panel>
    {role === 'customer' && <CustomerActions pickup={pickup} reload={resource.reload} />}
    {role === 'admin' && <AdminActions pickup={pickup} reload={resource.reload} />}
    {role === 'collector' && <CollectorActions pickup={pickup} reload={resource.reload} />}
    {role === 'recycler' && <ReceiptActions pickup={pickup} reload={resource.reload} />}
    <div className="dashboard-grid"><Panel title="Tracking timeline"><TrackingTimeline pickup={pickup} /></Panel><Panel title="Status history"><StatusHistory entries={pickup.statusHistory} /></Panel></div>
  </>}</DataState>;
}

function RescheduleForm({ endpoint, pickup, reload }) {
  const { busy, request } = useAction();
  return <form className="form-stack" onSubmit={event => {
    event.preventDefault();
    request('put', endpoint, formValues(event.currentTarget), reload);
  }}>
    <div className="form-grid"><Input name="preferredDate" label="New pickup date" type="date" min={today()} defaultValue={pickup.preferredDate} required /><Select name="preferredTime" label="Time slot" defaultValue={pickup.preferredTime} options={slots} /></div>
    <button className="button button-primary" disabled={busy}>{busy ? 'Saving…' : 'Reschedule pickup'}</button>
  </form>;
}

function CustomerActions({ pickup, reload }) {
  const { busy, request } = useAction();
  const endpoint = '/pickups/' + pickup._id;
  if (pickup.status === 'Completed') return <Panel title="Pickup feedback"><FeedbackForm pickup={pickup} /></Panel>;
  if (!editableStatuses.includes(pickup.status)) return null;
  return <div className="dashboard-grid"><Panel title="Reschedule pickup"><RescheduleForm endpoint={endpoint + '/reschedule'} pickup={pickup} reload={reload} /></Panel>
    <Panel title="Cancel pickup"><form className="form-stack" onSubmit={event => {
      event.preventDefault();
      if (window.confirm('Cancel this pickup and release its waste items?')) request('put', endpoint + '/cancel', formValues(event.currentTarget), reload);
    }}><Textarea name="reason" label="Reason (optional)" /><button disabled={busy} className="button button-danger">Cancel pickup</button></form></Panel>
  </div>;
}

function FeedbackForm({ pickup }) {
  const { busy, request } = useAction();
  const [submitted, setSubmitted] = useState(false);
  const resource = useData('/feedback/my-feedback?pickupId=' + pickup._id);
  return <DataState resource={resource}>{data => submitted || data.items.length > 0 ? <p className="small-note">Feedback was submitted for this pickup.</p> : <form className="form-stack" onSubmit={event => {
    event.preventDefault(); request('post', '/feedback', { ...formValues(event.currentTarget), pickupId: pickup._id }, () => setSubmitted(true));
  }}><Select name="rating" label="Rating" options={['5', '4', '3', '2', '1']} /><div className="form-grid"><Textarea name="collectionExperience" label="Collection experience" /><Textarea name="recyclingExperience" label="Recycling experience" /></div><Textarea name="comment" label="Comments" /><button className="button button-primary" disabled={busy}>Submit feedback</button></form>}</DataState>;
}

function AssignForm({ pickup, endpoint, reload }) {
  const collectors = useData('/admin/users?role=collector&status=active&approval=approved&limit=100');
  const centres = useData('/public/centres');
  const { busy, request } = useAction();
  return <DataState resource={collectors}>{people => <DataState resource={centres}>{locations =>
    <form className="form-stack" onSubmit={event => { event.preventDefault(); request('put', endpoint + '/assign', formValues(event.currentTarget), reload); }}>
      <Select label="Collector" name="collectorId" blank="Choose an approved collector" options={people.items.map(user => ({ value: user._id, label: user.name + ' · ' + user.address.city }))} defaultValue={pickup.collectorId?._id || ''} required />
      <Select label="Recycling centre" name="recyclingCentreId" blank="Choose an approved centre" options={locations.map(centre => ({ value: centre._id, label: centre.name + ' · ' + centre.address.city }))} defaultValue={pickup.recyclingCentreId?._id || ''} required />
      <button className="button button-primary" disabled={busy || !people.items.length || !locations.length}>Save assignment</button>
    </form>
  }</DataState>}</DataState>;
}

function AdminActions({ pickup, reload }) {
  const { busy, request } = useAction();
  const endpoint = '/admin/pickups/' + pickup._id;
  const canEdit = editableStatuses.includes(pickup.status);
  if (!canEdit && !pickup.issue?.reason) return null;
  return <div className="dashboard-grid">
    {canEdit && <Panel title="Review pickup">
      {pickup.status === 'Pending' && <button type="button" disabled={busy} className="button button-primary" onClick={() => request('put', endpoint + '/approve', {}, reload)}>Approve pickup</button>}
      <form className="form-stack" onSubmit={event => {
        event.preventDefault();
        if (window.confirm('Reject this pickup request?')) request('put', endpoint + '/reject', formValues(event.currentTarget), reload);
      }}><Textarea label="Rejection reason" name="reason" required /><button className="button button-danger" disabled={busy}>Reject pickup</button></form>
    </Panel>}
    {['Approved', 'Assigned', 'Scheduled'].includes(pickup.status) && <Panel title="Assign collector and centre"><AssignForm pickup={pickup} endpoint={endpoint} reload={reload} /></Panel>}
    <Panel title={pickup.issue?.reason ? 'Reschedule failed pickup' : 'Schedule or reschedule'}><RescheduleForm endpoint={endpoint + '/reschedule'} pickup={pickup} reload={reload} /></Panel>
  </div>;
}

function VerificationForm({ pickup, endpoint, reload }) {
  const [accepted, setAccepted] = useState(Object.fromEntries(pickup.wasteIds.map(item => [item._id, item.collectionAccepted ?? true])));
  const [proof, setProof] = useState({});
  const { busy, request } = useAction();
  function submit(event) {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    const form = new FormData();
    let proofIndex = 0;
    const items = pickup.wasteIds.map(item => {
      const itemId = item._id;
      const details = { wasteId: itemId, accepted: accepted[itemId], weight: values['w-' + itemId], quantity: values['q-' + itemId], condition: values['c-' + itemId], rejectionReason: values['r-' + itemId], remarks: values['m-' + itemId] };
      if (proof[itemId]?.[0]) {
        details.proofIndex = proofIndex++;
        form.append('proof', proof[itemId][0]);
      }
      return details;
    });
    form.append('items', JSON.stringify(items));
    request('put', endpoint + '/verify', form, reload);
  }
  return <form className="form-stack" onSubmit={submit}>{pickup.wasteIds.map(item => <fieldset className="form-block" key={item._id}>
    <legend>{item.productName}</legend>
    <label className="checkbox-row"><input type="checkbox" checked={accepted[item._id]} onChange={event => setAccepted({ ...accepted, [item._id]: event.target.checked })} /> Accepted for collection</label>
    <div className="form-grid">
      {accepted[item._id] && <><Input label="Actual weight (kg)" name={'w-' + item._id} type="number" min=".001" step=".001" defaultValue={item.verifiedWeight || item.estimatedWeight} required /><Input label="Actual quantity" name={'q-' + item._id} type="number" min="1" defaultValue={item.verifiedQuantity || item.quantity} required /></>}
      <Select label="Actual condition" name={'c-' + item._id} options={conditions} defaultValue={item.verifiedCondition || item.condition} />
      {!accepted[item._id] && <Input label="Rejection reason" name={'r-' + item._id} defaultValue={item.rejectionReason} required />}
    </div>
    <Textarea label="Verification remarks" name={'m-' + item._id} defaultValue={item.verificationRemarks} />
    <ImageUpload label="Item collection proof" max={1} selected={proof[item._id] || []} onChange={files => setProof({ ...proof, [item._id]: files })} />
  </fieldset>)}<button className="button button-primary" disabled={busy}>{busy ? 'Saving verification…' : 'Save verification'}</button></form>;
}

function CollectorActions({ pickup, reload }) {
  const { busy, request } = useAction();
  const endpoint = '/collector/pickups/' + pickup._id;
  const [proof, setProof] = useState([]);
  const active = pickup.status === 'Out for Pickup' && !pickup.issue?.reason;
  const verified = pickup.wasteIds.every(item => typeof item.collectionAccepted === 'boolean') && pickup.wasteIds.some(item => item.collectionAccepted);
  const canReport = ['Scheduled', 'Out for Pickup'].includes(pickup.status) && !pickup.issue?.reason;
  return <>
    {['Assigned', 'Scheduled', 'Collected'].includes(pickup.status) && !pickup.issue?.reason && <Panel title="Collection actions">
      {pickup.status === 'Assigned' && <button className="button button-primary" type="button" disabled={busy} onClick={() => request('put', endpoint + '/status', { status: 'Scheduled' }, reload)}>Confirm schedule</button>}
      {pickup.status === 'Scheduled' && <button className="button button-primary" type="button" disabled={busy} onClick={() => request('put', endpoint + '/status', { status: 'Out for Pickup' }, reload)}><Truck size={17} /> Start pickup</button>}
      {pickup.status === 'Collected' && <form className="form-stack" onSubmit={event => {
        event.preventDefault(); request('put', endpoint + '/deliver', formValues(event.currentTarget), reload);
      }}><Textarea label="Delivery remarks" name="remarks" /><button className="button button-primary" disabled={busy}>Mark delivered to recycler</button></form>}
    </Panel>}
    {active && <Panel title="Verify collection"><VerificationForm pickup={pickup} endpoint={endpoint} reload={reload} /></Panel>}
    {active && verified && <Panel title="Confirm collection"><form className="form-stack" onSubmit={event => {
      event.preventDefault(); const form = new FormData(event.currentTarget); proof.forEach(image => form.append('proof', image)); request('put', endpoint + '/collect', form, reload);
    }}><Textarea label="Collection remarks" name="remarks" /><ImageUpload label="Pickup proof" selected={proof} onChange={setProof} /><button className="button button-primary" disabled={busy}>Mark as collected</button></form></Panel>}
    {canReport && <Panel title="Report a failed attempt"><form className="form-stack" onSubmit={event => {
      event.preventDefault(); request('post', endpoint + '/report-issue', formValues(event.currentTarget), reload);
    }}><Select label="Reason" name="reason" options={failureReasons} /><Textarea label="Remarks" name="remarks" /><button className="button button-danger" disabled={busy}>Report issue</button></form></Panel>}
  </>;
}

function ReceiptActions({ pickup, reload }) {
  const { busy, request } = useAction();
  const [proof, setProof] = useState([]);
  const accepted = pickup.wasteIds.filter(item => item.collectionAccepted);
  if (pickup.receivedAt) return <Panel title="Recycling receipt"><p>Received {formatTime(pickup.receivedAt)}.</p><Link className="button button-outline" to={'/app/recycler/received?pickupId=' + pickup._id}>Open recycling records</Link></Panel>;
  if (pickup.status !== 'Delivered to Recycler') return null;
  return <Panel title="Confirm waste receipt"><form className="form-stack" onSubmit={event => {
    event.preventDefault();
    const fields = formValues(event.currentTarget);
    const form = new FormData();
    form.append('pickupId', pickup._id);
    form.append('items', JSON.stringify(accepted.map(item => ({ wasteId: item._id, weight: fields['w-' + item._id], discrepancy: fields['d-' + item._id] }))));
    proof.forEach(image => form.append('proof', image));
    request('post', '/recycler/receive', form, reload);
  }}>{accepted.map(item => <fieldset className="form-block" key={item._id}><legend>{item.productName} · {item.verifiedWeight} kg verified at collection</legend><div className="form-grid"><Input label="Received weight (kg)" name={'w-' + item._id} type="number" min="0" step=".001" defaultValue={item.verifiedWeight} required /><Input label="Discrepancy explanation" name={'d-' + item._id} placeholder="Required if weight differs" /></div></fieldset>)}<ImageUpload selected={proof} onChange={setProof} label="Receipt proof" /><button className="button button-primary" disabled={busy}>{busy ? 'Confirming…' : 'Confirm receipt'}</button></form></Panel>;
}

export function ScanPickup() {
  const { user } = useApp();
  const [showScanner, setShowScanner] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  async function lookup(value) {
    const match = value.toUpperCase().match(/ECO-[A-F0-9]{16}$/);
    if (!match) { toast.error('Enter a valid EcoBridge pickup tracking ID.'); return; }
    setCode(match[0]);
    setBusy(true);
    try {
      const pickup = await getData('/pickups/scan/' + encodeURIComponent(match[0]));
      navigate('/app/' + user.role + '/pickups/' + pickup._id);
    } catch (error) { toast.error(messageFor(error)); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    if (!showScanner) return;
    let scanner;
    let stopped = false;
    let scanned = false;
    import('html5-qrcode').then(({ Html5QrcodeScanner }) => {
      if (stopped) return;
      scanner = new Html5QrcodeScanner('pickup-qr-reader', { fps: 8, qrbox: 220 }, false);
      scanner.render(value => {
        if (scanned) return;
        scanned = true;
        setShowScanner(false);
        lookup(value);
      });
    }).catch(() => toast.error('Scanner unavailable. Enter the tracking ID manually.'));
    return () => { stopped = true; scanner?.clear().catch(() => {}); };
  }, [showScanner]);

  return <>
    <Header title="Scan Pickup QR Code" description="Open the assigned pickup by camera, image file or tracking ID." />
    <div className="dashboard-grid"><Panel title="QR scanner">
      {!showScanner ? <button className="button button-primary" type="button" onClick={() => setShowScanner(true)}><Camera size={18} /> Enable scanner</button> : <><div id="pickup-qr-reader" /><button type="button" className="button button-outline" onClick={() => setShowScanner(false)}>Close scanner</button></>}
      <p className="small-note">Camera access requires HTTPS or localhost. You can also upload an image of the QR code.</p>
    </Panel><Panel title="Enter tracking ID"><form className="form-stack" onSubmit={event => { event.preventDefault(); lookup(code.trim()); }}><Input label="Tracking ID" value={code} onChange={event => setCode(event.target.value)} placeholder="ECO-…" required /><button className="button button-primary" disabled={busy}><Search size={16} /> Open pickup</button></form></Panel></div>
  </>;
}
