import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { AddressFields, addressValues, DataState, Details, formatDate, formatNumber, formValues, fullAddress, Header, ImageUpload, Input, Paginated, Panel, Select, Status, Table, Textarea, useAction, useData } from '../components/UI';
import { PrivateFile } from './Community';
import { PickupTable } from './Pickups';
import { TransactionTable } from './Overview';

const roles = { customer: 'Customers', collector: 'Collectors', recycler: 'Recyclers' };

export function Accounts({ role }) {
  return <>
    <Header title={'Manage ' + roles[role]} description="Review account information and approval or activation status." />
    <Paginated endpoint="/admin/users" params={{ role }} searchPlaceholder="Search name, email, mobile or city" filters={[
      ['status', 'Account status', ['active', 'inactive']], ...(role === 'customer' ? [] : [['approval', 'Approval', ['pending', 'approved', 'rejected']]])
    ]} columns={[
      ['Name', user => <Link className="text-link" to={'/app/admin/users/' + user._id}>{user.name}</Link>], ['Email', 'email'], ['Mobile', 'mobile'],
      ['Location', user => user.address?.city], ['Status', user => <Status value={user.status} />],
      ...(role === 'customer' ? [] : [['Approval', user => <Status value={user.approvalStatus} />]]),
      ...(role === 'recycler' ? [['Centre', user => user.recyclingCentreId?.name]] : [])
    ]} />
  </>;
}

export function AccountDetail() {
  const { id } = useParams();
  const endpoint = '/admin/users/' + id;
  const resource = useData(endpoint);
  const { busy, request } = useAction();

  return <DataState resource={resource}>{data => {
    const { user, wallet, waste, pickups, transactions, records, collectedWeight } = data;
    return <>
      <Header title={user.name} description={user.role + ' account'}><Link className="button button-outline" to={'/app/admin/' + roles[user.role].toLowerCase()}>All {roles[user.role].toLowerCase()}</Link></Header>
      <div className="dashboard-grid">
        <Panel title="Account details"><Details items={[
          ['Email', user.email], ['Mobile', user.mobile], ['Address', fullAddress(user.address)], ['Registered', formatDate(user.createdAt)],
          ['Status', <Status value={user.status} />], ['Approval', <Status value={user.approvalStatus} />],
          ...(user.role === 'collector' ? [['Assigned pickups', data.assigned], ['Completed pickups', data.completed], ['Total collected weight', formatNumber(collectedWeight) + ' kg']] : []),
          ...(user.role === 'recycler' ? [['Centre', user.recyclingCentreId?.name || 'Awaiting submission']] : []),
          ...(wallet ? [['Wallet balance', formatNumber(wallet.balance) + ' points']] : [])
        ]} /></Panel>
        <Panel title="Account controls">
          <button type="button" disabled={busy} className={user.status === 'active' ? 'button button-danger' : 'button button-primary'} onClick={() => request('put', endpoint + '/status', { status: user.status === 'active' ? 'inactive' : 'active' }, resource.reload)}>{user.status === 'active' ? 'Deactivate account' : 'Activate account'}</button>
          {user.role !== 'customer' && <form className="form-stack" onSubmit={event => {
            event.preventDefault(); request('put', endpoint + '/approval', formValues(event.currentTarget), resource.reload);
          }}><Select name="approvalStatus" label="Approval status" options={['pending', 'approved', 'rejected']} defaultValue={user.approvalStatus} /><button className="button button-primary" disabled={busy}>Save approval</button></form>}
          {user.recyclingCentreId && <Link className="button button-outline" to={'/app/admin/centres?search=' + encodeURIComponent(user.recyclingCentreId.name)}>Review recycling centre</Link>}
        </Panel>
      </div>
      <Panel title="Recent pickups"><PickupTable role="admin" items={pickups} compact /></Panel>
      {user.role === 'customer' && <>
        <Panel title="Recent waste registrations"><Table items={waste} columns={[
          ['Item', item => <Link className="text-link" to={'/app/admin/waste/' + item._id}>{item.productName}</Link>],
          ['Status', item => <Status value={item.status} />], ['Weight estimate', item => item.estimatedWeight + ' kg']
        ]} /></Panel>
        <Panel title="Wallet transactions"><TransactionTable items={transactions} /></Panel>
        <Panel title="Wallet adjustment"><form className="form-stack" onSubmit={event => {
          event.preventDefault();
          const form = event.currentTarget;
          if (window.confirm('Apply this points adjustment to ' + user.name + '?')) request('post', '/admin/wallet-adjustment', { ...formValues(form), userId: user._id }, () => { form.reset(); resource.reload(); });
        }}><div className="form-grid"><Select name="direction" label="Direction" options={['credit', 'debit']} /><Input label="Points" name="points" type="number" min="1" required /></div><Textarea label="Reason for adjustment" name="reason" required /><button className="button button-primary" disabled={busy}>Apply adjustment</button></form></Panel>
      </>}
      {user.role === 'recycler' && <Panel title="Recent recycling records"><Table items={records} columns={[
        ['Record', record => <Link className="text-link" to={'/app/admin/records/' + record._id}>{record._id}</Link>],
        ['Status', record => <Status value={record.status} />], ['Recycled weight', record => record.recycledWeight + ' kg'], ['Date', record => formatDate(record.recyclingDate)]
      ]} /></Panel>}
    </>;
  }}</DataState>;
}

export function CatalogueAdmin({ rewards = false }) {
  const [editor, setEditor] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const { busy, request } = useAction();
  const endpoint = rewards ? '/admin/rewards' : '/categories';
  const list = rewards ? '/admin/rewards' : '/admin/categories';
  const name = rewards ? 'reward' : 'category';

  function updated() {
    setEditor(null);
    setRefresh(value => value + 1);
  }

  return <>
    <Header title={rewards ? 'Reward Management' : 'Waste Categories'} description={rewards ? 'Manage demo reward costs, availability and terms.' : 'Manage accepted items and reward rates per kilogram.'}>
      <button type="button" className="button button-primary" onClick={() => { setEditor({}); window.scrollTo(0, 0); }}><Plus size={17} /> Add {name}</button>
    </Header>
    {editor && <CatalogueForm key={editor._id || 'new'} item={editor} rewards={rewards} endpoint={endpoint} closed={() => setEditor(null)} saved={updated} />}
    <Paginated endpoint={list} refresh={refresh} searchPlaceholder={'Search ' + name + ' name'} columns={[
      ['Name', 'name'], rewards ? ['Required points', 'requiredPoints'] : ['Points / kg', 'pointsPerKg'],
      rewards ? ['Quantity', 'availableQuantity'] : ['Accepted items', item => item.acceptedItems.join(', ')],
      ...(rewards ? [['Expiry', item => formatDate(item.expiryDate)]] : []),
      ['Status', item => <Status value={item.isActive ? 'active' : 'inactive'} />],
      ['Actions', item => <div className="page-actions">
        <button className="button button-outline" type="button" onClick={() => { setEditor(item); window.scrollTo(0, 0); }}>Edit</button>
        {(!rewards || item.isActive) && <button className="button button-danger" type="button" disabled={busy} onClick={() => {
          if (window.confirm((rewards ? 'Deactivate ' : 'Delete ') + item.name + '?')) request('delete', endpoint + '/' + item._id, undefined, updated);
        }}>{rewards ? 'Deactivate' : 'Delete'}</button>}
      </div>]
    ]} />
  </>;
}

function CatalogueForm({ item, rewards, endpoint, closed, saved }) {
  const { busy, request } = useAction();
  const [image, setImage] = useState([]);
  return <form className="surface form-panel wide-form" onSubmit={event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (image.length) form.append('image', image[0]);
    request(item._id ? 'put' : 'post', item._id ? endpoint + '/' + item._id : endpoint, form, saved);
  }}>
    <h2>{(item._id ? 'Edit ' : 'Add ') + (rewards ? 'reward' : 'waste category')}</h2>
    <Input label="Name" name="name" defaultValue={item.name} required />
    <Textarea label="Description" name="description" defaultValue={item.description} required />
    {rewards ? <>
      <div className="form-grid"><Input label="Required points" name="requiredPoints" type="number" min="1" defaultValue={item.requiredPoints} required />
        <Input label="Available quantity" name="availableQuantity" type="number" min="0" defaultValue={item.availableQuantity ?? 0} required />
        <Input label="Expiry date" name="expiryDate" type="date" defaultValue={item.expiryDate?.slice(0, 10)} />
        <Select label="Availability" name="isActive" defaultValue={item.isActive === false ? 'false' : 'true'} options={[{ value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }]} />
      </div><Textarea label="Terms and conditions" name="terms" defaultValue={item.terms} required />
    </> : <>
      <Input label="Accepted items (comma-separated)" name="acceptedItems" defaultValue={item.acceptedItems?.join(', ')} required />
      <div className="form-grid"><Input label="Points per kilogram" name="pointsPerKg" type="number" min="0" step=".01" defaultValue={item.pointsPerKg ?? 0} required />
        <Select label="Availability" name="isActive" defaultValue={item.isActive === false ? 'false' : 'true'} options={[{ value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }]} /></div>
    </>}
    {item.image?.url && <img className="evidence-image" src={item.image.url} alt={item.name} />}
    <ImageUpload label={item.image?.url ? 'Replace image' : 'Add image'} max={1} selected={image} onChange={setImage} />
    <div className="page-actions"><button className="button button-primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button><button type="button" className="button button-outline" onClick={closed}>Cancel</button></div>
  </form>;
}

export function MyCentre() {
  const resource = useData('/centres/my-centre');
  const categories = useData('/categories');
  return <>
    <Header title="My Recycling Centre" description="Submit your centre details and verification documents for administrator review." />
    <DataState resource={resource}>{centre => <DataState resource={categories}>{list => <CentreForm centre={centre} categories={list} saved={resource.reload} />}</DataState>}</DataState>
  </>;
}

function CentreForm({ centre, categories, saved }) {
  const [documents, setDocuments] = useState([]);
  const [accepted, setAccepted] = useState((centre?.acceptedCategories || []).map(category => category._id));
  const { busy, request } = useAction();
  return <form className="surface form-panel wide-form" onSubmit={event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const values = Object.fromEntries(form);
    form.set('address', JSON.stringify(addressValues(values)));
    form.set('acceptedCategories', JSON.stringify(accepted));
    documents.forEach(document => form.append('documents', document));
    request(centre ? 'put' : 'post', centre ? '/centres/' + centre._id : '/centres', form, () => { setDocuments([]); saved(); });
  }}>
    {centre && <div className="page-actions"><Status value={centre.approvalStatus} /><Status value={centre.isActive ? 'active' : 'inactive'} /></div>}
    <div className="form-grid">
      <Input label="Centre name" name="name" defaultValue={centre?.name} required /><Input label="Owner or organization name" name="organizationName" defaultValue={centre?.organizationName} required />
      <Input label="Contact person" name="contactPerson" defaultValue={centre?.contactPerson} required /><Input label="Contact email" name="email" type="email" defaultValue={centre?.email} required />
      <Input label="Mobile number" name="mobile" type="tel" defaultValue={centre?.mobile} required /><Input label="Daily capacity (kg)" name="processingCapacity" type="number" min=".001" step=".001" defaultValue={centre?.processingCapacity} required />
      <Input label="Operating hours" name="operatingHours" defaultValue={centre?.operatingHours} required /><Input label="Registration or certification number" name="certificationNumber" defaultValue={centre?.certificationNumber} required />
    </div>
    <AddressFields value={centre?.address} />
    <fieldset className="form-block"><legend>Accepted waste categories</legend><div className="form-grid">{categories.map(category => <label className="checkbox-row" key={category._id}>
      <input type="checkbox" checked={accepted.includes(category._id)} onChange={event => setAccepted(event.target.checked ? [...accepted, category._id] : accepted.filter(id => id !== category._id))} />{category.name}
    </label>)}</div></fieldset>
    {centre?.verificationDocuments?.length > 0 && <div className="page-actions">{centre.verificationDocuments.map((document, index) => <PrivateFile key={document._id} endpoint={'/centres/' + centre._id + '/documents/' + document._id}>Document {index + 1}</PrivateFile>)}</div>}
    <ImageUpload label={centre ? 'Replace verification documents' : 'Verification documents'} selected={documents} onChange={setDocuments} documents />
    <button className="button button-primary" disabled={busy || !accepted.length || (!centre && !documents.length)}>{busy ? 'Submitting…' : 'Submit for review'}</button>
  </form>;
}

export function ManageCentres() {
  const [query] = useSearchParams();
  const search = query.get('search') || '';
  const [selected, setSelected] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const { busy, request } = useAction();

  return <>
    <Header title="Recycling Centres" description="Review centre submissions and control their public listing and assignment availability." />
    {selected && <Panel title={selected.name}>
      <Details items={[
        ['Organization', selected.organizationName], ['Owner', selected.ownerId?.name], ['Contact', selected.contactPerson],
        ['Email', selected.email], ['Mobile', selected.mobile], ['Address', fullAddress(selected.address)],
        ['Operating hours', selected.operatingHours], ['Daily capacity', selected.processingCapacity + ' kg'],
        ['Registration or certification number', selected.certificationNumber], ['Categories', selected.acceptedCategories.map(category => category.name).join(', ')]
      ]} />
      <div className="page-actions">{selected.verificationDocuments?.map((document, index) => <PrivateFile key={document._id} endpoint={'/centres/' + selected._id + '/documents/' + document._id}>Verification document {index + 1}</PrivateFile>)}</div>
      <form className="form-stack" onSubmit={event => {
        event.preventDefault();
        const values = formValues(event.currentTarget);
        request('put', '/admin/centres/' + selected._id + '/approval', { approvalStatus: values.approvalStatus, isActive: values.isActive === 'true' }, () => {
          setSelected(null); setRefresh(value => value + 1);
        });
      }}>
        <div className="form-grid"><Select label="Approval" name="approvalStatus" defaultValue={selected.approvalStatus} options={['pending', 'approved', 'rejected']} /><Select label="Availability" name="isActive" defaultValue={String(selected.isActive)} options={[{ value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }]} /></div>
        <div className="page-actions"><button className="button button-primary" disabled={busy}>Save review</button><button type="button" className="button button-outline" onClick={() => setSelected(null)}>Close</button></div>
      </form>
    </Panel>}
    <Paginated key={search} endpoint="/admin/centres" initialSearch={search} refresh={refresh} searchPlaceholder="Search centre or location" filters={[[ 'status', 'Approval', ['pending', 'approved', 'rejected'] ]]} columns={[
      ['Centre', 'name'], ['Owner', centre => centre.ownerId?.name], ['Location', centre => centre.address?.city],
      ['Approval', centre => <Status value={centre.approvalStatus} />], ['Availability', centre => <Status value={centre.isActive ? 'active' : 'inactive'} />],
      ['Review', centre => <button className="button button-outline" type="button" onClick={() => { setSelected(centre); window.scrollTo(0, 0); }}>Review centre</button>]
    ]} />
  </>;
}

export function Settings() {
  const resource = useData('/admin/settings');
  const { busy, request } = useAction();
  const badges = ['Eco Beginner', 'Green Contributor', 'Eco Warrior', 'Sustainability Champion'];
  return <>
    <Header title="Platform Settings" description="Set a support contact email and configure recycling badge thresholds." />
    <DataState resource={resource}>{settings => <form className="surface form-panel wide-form" onSubmit={event => {
      event.preventDefault();
      const values = formValues(event.currentTarget);
      request('put', '/admin/settings', { contactEmail: values.contactEmail, badgeWeights: badges.map((_, index) => values['weight' + index]) }, resource.reload);
    }}>
      <Input label="Public support email" name="contactEmail" type="email" defaultValue={settings.contactEmail} />
      <div className="form-grid">{badges.map((badge, index) => <Input key={badge} label={badge + ' threshold (kg)'} name={'weight' + index} type="number" min=".001" step=".001" defaultValue={settings.badgeWeights[index]} required />)}</div>
      <button className="button button-primary" disabled={busy}>Save settings</button>
    </form>}</DataState>
  </>;
}
