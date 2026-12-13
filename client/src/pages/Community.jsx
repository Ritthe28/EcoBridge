import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Bell, Check, Download, ExternalLink, Plus, Printer, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { getData, messageFor } from '../api';
import { AddressFields, addressValues, DataState, Details, formatDate, formatTime, formValues, fullAddress, Header, ImageUpload, Input, issueCategories, Paginated, Panel, Select, Status, Table, Textarea, ticketStatuses, useAction, useData } from '../components/UI';
import { useApp } from '../context/AppContext';
import { PasswordField } from './Auth';
import { Brand } from './Public';

export function PrivateFile({ endpoint, children }) {
  const [busy, setBusy] = useState(false);
  async function open() {
    setBusy(true);
    try {
      // Open the short-lived link in this tab so the browser can follow the signed download.
      const data = await getData(endpoint);
      const link = document.createElement('a');
      link.href = data.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.click();
    } catch (error) { toast.error(messageFor(error)); }
    finally { setBusy(false); }
  }
  return <button className="button button-outline" type="button" disabled={busy} onClick={open}><ExternalLink size={15} />{busy ? 'Opening…' : children}</button>;
}

export function Profile() {
  const { user, refreshUser, logout } = useApp();
  const { busy, request } = useAction();
  const navigate = useNavigate();
  const [files, setFiles] = useState([]);
  function save(event) {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    request('put', '/users/profile', { name: values.name, mobile: values.mobile, address: addressValues(values) }, refreshUser);
  }
  function saveImage(event) {
    event.preventDefault();
    const form = new FormData();
    form.append('image', files[0]);
    request('put', '/users/profile-image', form, () => { setFiles([]); refreshUser(); });
  }
  function changePassword(event) {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    if (values.password !== values.confirmPassword) { toast.error('Passwords must match.'); return; }
    request('put', '/auth/change-password', values, async () => { await logout(); navigate('/login', { replace: true }); });
  }

  return <>
    <Header title="My Profile" description="Manage your account details, profile image and password." />
    <div className="dashboard-grid">
      <Panel title="Account information"><Details items={[
        ['Name', user.name], ['Email', user.email], ['Role', user.role],
        ['Account status', <Status value={user.status} />], ['Approval', <Status value={user.approvalStatus} />],
        ['Registered', formatDate(user.createdAt)], ['Address', fullAddress(user.address)]
      ]} /></Panel>
      <Panel title="Profile image">
        {user.profileImage?.url && <img className="avatar profile-avatar" src={user.profileImage.url} alt={user.name} />}
        <form className="form-stack" onSubmit={saveImage}><ImageUpload max={1} selected={files} onChange={setFiles} label="Choose profile image" /><button className="button button-primary" disabled={busy || files.length === 0}>Update image</button></form>
      </Panel>
      <Panel title="Contact and address"><form className="form-stack" onSubmit={save}>
        <div className="form-grid"><Input name="name" label="Full name" defaultValue={user.name} required /><Input name="mobile" label="Mobile number" type="tel" defaultValue={user.mobile} required /></div>
        <AddressFields value={user.address} /><button className="button button-primary" disabled={busy}>Save profile</button>
      </form></Panel>
      <Panel title="Change password"><form className="form-stack" onSubmit={changePassword}>
        <PasswordField label="Current password" name="currentPassword" autoComplete="current-password" minLength={1} />
        <PasswordField label="New password" name="password" /><PasswordField label="Confirm new password" name="confirmPassword" />
        <button className="button button-primary" disabled={busy}>Change password</button>
      </form></Panel>
    </div>
  </>;
}

export function Notifications() {
  const { user, unread, refreshUnread } = useApp();
  const { busy, request } = useAction();
  const [refresh, setRefresh] = useState(0);
  const reload = () => { setRefresh(value => value + 1); refreshUnread(); };
  const base = '/app/' + user.role;
  function related(notification) {
    if (notification.type === 'pickup') return 'pickups/' + notification.referenceId;
    if (notification.type === 'support' && ['admin', 'customer'].includes(user.role)) return 'support/' + notification.referenceId;
    if (notification.type === 'wallet' && user.role === 'customer') return 'wallet';
    if (notification.type === 'centre' && user.role === 'admin') return 'centres';
    if (notification.type === 'account' && user.role !== 'admin') return 'profile';
    return null;
  }
  return <>
    <Header title="Notifications" description={unread + ' unread notifications'}><button type="button" className="button button-outline" disabled={busy || !unread} onClick={() => request('put', '/notifications/read-all', {}, reload)}><Check size={16} /> Mark all as read</button></Header>
    <Paginated endpoint="/notifications" refresh={refresh} empty="You’re all caught up." render={items => <div className="notification-list">{items.map(item => {
      const route = related(item);
      return <article key={item._id} className={'surface notification ' + (item.isRead ? '' : 'unread')}><span className="stat-icon"><Bell size={18} /></span><div><h3>{item.title}</h3><p>{item.message}</p><small>{formatTime(item.createdAt)}</small>{route && <Link to={base + '/' + route} className="text-link">View related record</Link>}</div><div className="page-actions">
        {!item.isRead && <button className="icon-button" type="button" aria-label="Mark notification as read" disabled={busy} onClick={() => request('put', '/notifications/' + item._id + '/read', {}, reload)}><Check size={17} /></button>}
        <button className="icon-button" type="button" aria-label="Delete notification" disabled={busy} onClick={() => request('delete', '/notifications/' + item._id, undefined, reload)}><Trash2 size={17} /></button>
      </div></article>;
    })}</div>} />
  </>;
}

export function SupportList({ admin = false }) {
  const base = '/app/' + (admin ? 'admin' : 'customer');
  return <>
    <Header title={admin ? 'Support Tickets' : 'Support'} description="Read messages and track responses from EcoBridge support.">
      {!admin && <Link className="button button-primary" to={base + '/support/new'}><Plus size={17} /> Open a ticket</Link>}
    </Header>
    <Paginated endpoint={admin ? '/admin/support' : '/support/my-tickets'} searchPlaceholder="Search ticket subject" filters={[[ 'status', 'Status', ticketStatuses ]]} columns={[
      ['Subject', ticket => <Link className="text-link" to={base + '/support/' + ticket._id}>{ticket.subject}</Link>],
      ...(admin ? [['Submitted by', 'contactName'], ['Email', 'contactEmail']] : []), ['Category', 'category'], ['Status', ticket => <Status value={ticket.status} />], ['Opened', ticket => formatDate(ticket.createdAt)]
    ]} empty="No support tickets found." />
  </>;
}

export function SupportForm() {
  const [images, setImages] = useState([]);
  const pickups = useData('/pickups/my-pickups?limit=100');
  const { busy, request } = useAction();
  const navigate = useNavigate();
  return <>
    <Header title="Open a Support Ticket" />
    <form className="surface form-panel wide-form" onSubmit={event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      images.forEach(image => form.append('attachments', image));
      request('post', '/support', form, ticket => navigate('/app/customer/support/' + ticket._id));
    }}>
      <Input name="subject" label="Subject" maxLength={140} required />
      <div className="form-grid"><Select name="category" label="Issue category" options={issueCategories} />
        <Select name="pickupId" label="Related pickup" blank="None" options={(pickups.data?.items || []).map(pickup => ({ value: pickup._id, label: pickup.trackingId + ' · ' + pickup.status }))} /></div>
      <Textarea label="Description" name="description" maxLength={3000} required />
      <ImageUpload label="Optional attachments" selected={images} onChange={setImages} max={3} />
      <button className="button button-primary" disabled={busy}>{busy ? 'Sending…' : 'Submit ticket'}</button>
    </form>
  </>;
}

export function SupportDetail({ admin = false }) {
  const { id } = useParams();
  const endpoint = '/support/' + id;
  const resource = useData(endpoint);
  const { busy, request } = useAction();
  const base = '/app/' + (admin ? 'admin' : 'customer');

  return <DataState resource={resource}>{ticket => <>
    <Header title={ticket.subject} description={ticket.category + ' · ' + formatDate(ticket.createdAt)}><Link className="button button-outline" to={base + '/support'}>All tickets</Link></Header>
    <Panel title="Original message"><Status value={ticket.status} /><p className="preserve-lines">{ticket.description}</p>
      {admin && <Details items={[['Contact name', ticket.contactName], ['Contact email', <a className="text-link" href={'mailto:' + ticket.contactEmail}>{ticket.contactEmail}</a>]]} />}
      {ticket.pickupId && <Link className="text-link" to={base + '/pickups/' + ticket.pickupId}>Open related pickup</Link>}
      <div className="page-actions">{ticket.attachments.map((image, index) => <PrivateFile key={image._id} endpoint={endpoint + '/attachments/' + image._id}>Attachment {index + 1}</PrivateFile>)}</div>
    </Panel>
    <Panel title="Replies">{ticket.replies.length ? <ol className="history-list">{ticket.replies.map(reply => <li key={reply._id}><strong>{reply.userId?.name || 'EcoBridge Support'}</strong><small>{formatTime(reply.date)}</small><p className="preserve-lines">{reply.message}</p></li>)}</ol> : <p className="small-note">No replies yet.</p>}
      {ticket.status !== 'Closed' && <form className="form-stack" onSubmit={event => {
        event.preventDefault();
        const form = event.currentTarget;
        request('post', endpoint + '/reply', formValues(form), () => { form.reset(); resource.reload(); });
      }}><Textarea name="message" label="Write a reply" required maxLength={3000} /><button className="button button-primary" disabled={busy}>Send reply</button></form>}
    </Panel>
    {admin && <Panel title="Update ticket status"><form className="form-stack" onSubmit={event => {
      event.preventDefault(); request('put', '/admin/support/' + id + '/status', formValues(event.currentTarget), resource.reload);
    }}><Select name="status" label="Status" options={ticketStatuses} defaultValue={ticket.status} /><button className="button button-primary" disabled={busy}>Save status</button></form></Panel>}
  </>}</DataState>;
}

export function FeedbackList() {
  return <><Header title="Customer Feedback" /><Paginated endpoint="/admin/feedback" columns={[
    ['Pickup', feedback => <Link className="text-link" to={'/app/admin/pickups/' + feedback.pickupId?._id}>{feedback.pickupId?.trackingId}</Link>],
    ['Customer', feedback => feedback.userId?.name], ['Rating', feedback => feedback.rating + ' / 5'], ['Collection', 'collectionExperience'],
    ['Recycling', 'recyclingExperience'], ['Comments', 'comment'], ['Submitted', feedback => formatDate(feedback.createdAt)]
  ]} /></>;
}

export function Certificates() {
  return <>
    <Header title="Recycling Acknowledgements" description="View and print acknowledgements for successfully recycled pickups." />
    <Paginated endpoint="/certificates" empty="Your recycling acknowledgements will appear here." columns={[
      ['Certificate ID', certificate => <Link className="text-link" to={'/app/customer/certificates/' + certificate._id}>{certificate.certificateId}</Link>],
      ['Tracking ID', 'trackingId'], ['Centre', 'centreName'], ['Weight recycled', item => item.recycledWeight + ' kg'], ['Issued', item => formatDate(item.issuedAt)]
    ]} />
  </>;
}

export function CertificateDetail() {
  const { id } = useParams();
  const resource = useData('/certificates/' + id);
  return <DataState resource={resource}>{certificate => <>
    <div className="no-print"><Header title="Recycling Acknowledgement">
      <Link className="button button-outline" to="/app/customer/certificates">All acknowledgements</Link>
      <button type="button" className="button button-primary" onClick={() => window.print()}><Printer size={17} /> Print or save PDF</button>
    </Header></div>
    <article className="certificate-sheet"><Brand /><p className="eyebrow">EcoBridge Recycling Acknowledgement</p><h2>{certificate.customerName}</h2>
      <p>EcoBridge acknowledges the verified recycling of <strong>{certificate.recycledWeight} kg</strong> of electronic waste at {certificate.centreName}.</p>
      <Details items={[['Certificate ID', certificate.certificateId], ['Tracking ID', certificate.trackingId], ['Waste categories', certificate.categories.join(', ')], ['Recycling completion', formatDate(certificate.issuedAt)]]} />
      <img src={certificate.qrCode} width={125} height={125} alt="QR code for certificate verification" />
      <Link className="text-link no-print" to={'/verify/' + certificate.certificateId}>Verify this acknowledgement</Link>
    </article>
  </>}</DataState>;
}
