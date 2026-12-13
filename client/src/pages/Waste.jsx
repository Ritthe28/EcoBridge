import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CalendarDays, PackagePlus } from 'lucide-react';
import { AddressFields, addressValues, conditions, DataState, Details, Empty, formatDate, formatNumber, formValues, Header, ImageUpload, Input, Paginated, Panel, Pictures, Select, slots, Status, Textarea, today, useAction, useData } from '../components/UI';
import { useApp } from '../context/AppContext';

const categoryOptions = categories => (categories || []).map(category => ({ value: category._id, label: category.name }));

export function WasteList({ admin = false }) {
  const categories = useData('/categories');
  const base = '/app/' + (admin ? 'admin' : 'customer');
  return <>
    <Header title={admin ? 'Waste Registrations' : 'My E-Waste'} description="Browse registered items, categories and collection status.">{!admin && <Link to={base + '/waste/new'} className="button button-primary"><PackagePlus size={17} /> Register E-Waste</Link>}</Header>
    <Paginated endpoint={admin ? '/admin/waste' : '/waste/my-waste'} searchPlaceholder="Search product, brand or category" filters={[
      ['categoryId', 'Category', categoryOptions(categories.data)], ['status', 'Status', ['Registered', 'Pickup requested', 'Collected', 'Delivered to Recycler', 'Received', 'Recycling in Progress', 'Recycled', 'Rejected']], ['from', 'From'], ['to', 'To']
    ]} empty="No waste registrations match your search." columns={[
      ['Item', item => <Link className="text-link" to={base + '/waste/' + item._id}>{item.productName}</Link>],
      ...(admin ? [['Customer', item => item.userId?.name]] : []),
      ['Category', item => item.categoryId?.name], ['Quantity', 'quantity'], ['Estimated weight', item => formatNumber(item.estimatedWeight) + ' kg'],
      ['Status', item => <Status value={item.status} />], ['Registered', item => formatDate(item.createdAt)]
    ]} />
  </>;
}

export function WasteDetails({ admin = false }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const resource = useData('/waste/' + id);
  const { busy, request } = useAction();
  const base = '/app/' + (admin ? 'admin' : 'customer');

  return <DataState resource={resource}>{waste => <>
    <Header title={waste.productName} description={'Waste ID ' + waste._id}>
      <Link className="button button-outline" to={base + '/waste'}>All waste</Link>
      {!admin && waste.status === 'Registered' && !waste.activePickupId && <>
        <Link className="button button-primary" to={base + '/waste/' + id + '/edit'}>Edit waste</Link>
        <button className="button button-danger" type="button" disabled={busy} onClick={() => {
          if (window.confirm('Delete this waste registration?')) request('delete', '/waste/' + id, undefined, () => navigate(base + '/waste'));
        }}>Delete</button>
      </>}
    </Header>
    <div className="dashboard-grid">
      <Panel title="Item details"><Details items={[
        ['Status', <Status value={waste.status} />], ['Category', waste.categoryId?.name], ['Brand', waste.brand || '—'], ['Model', waste.model || '—'],
        ['Quantity', waste.quantity], ['Condition', waste.condition], ['Approximate age', waste.age || '—'],
        ['Registered', formatDate(waste.createdAt)], ['Estimated weight', formatNumber(waste.estimatedWeight) + ' kg'],
        ['Verified weight', waste.verifiedWeight == null ? 'Pending verification' : formatNumber(waste.verifiedWeight) + ' kg'],
        ['Description', waste.description || '—'], ['Instructions', waste.remarks || '—']
      ]} /><Pictures images={waste.images} /></Panel>
      <Panel title="Pickup and recycling"><Details items={[
        ['Related pickup', waste.pickup ? <Link className="text-link" to={base + '/pickups/' + waste.pickup._id}>{waste.pickup.trackingId}</Link> : 'Awaiting pickup'],
        ['Estimated reward', formatNumber(waste.estimatedReward) + ' points'], ['Final reward', waste.finalReward == null ? 'Pending recycling' : formatNumber(waste.finalReward) + ' points'],
        ['Recycled weight', waste.recycledWeight == null ? 'Pending recycling' : formatNumber(waste.recycledWeight) + ' kg'],
        ['Recycling method', waste.recycling?.recyclingMethod || '—'], ['Recycling date', formatDate(waste.recycling?.recyclingDate)],
        ['Recovered materials', waste.recycling?.recoveredMaterials || '—'], ['Rejection reason', waste.rejectionReason || '—']
      ]} /><Pictures images={waste.recycling?.proofImages} /></Panel>
    </div>
  </>}</DataState>;
}

export function WasteForm({ edit = false }) {
  const { id } = useParams();
  const resource = useData(edit ? '/waste/' + id : null);
  const categories = useData('/categories');
  return <>
    <Header title={edit ? 'Edit E-Waste' : 'Register E-Waste'} description="Tell us what you would like to recycle." />
    <DataState resource={categories}>{available => edit ? <DataState resource={resource}>{waste => <WasteFields waste={waste} categories={available} />}</DataState> : <WasteFields categories={available} />}</DataState>
  </>;
}

function WasteFields({ waste, categories }) {
  const [images, setImages] = useState([]);
  const [existing, setExisting] = useState(waste?.images || []);
  const { busy, request } = useAction();
  const navigate = useNavigate();
  const editable = !waste || (!waste.activePickupId && waste.status === 'Registered');

  function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.delete('image');
    form.set('keptImages', JSON.stringify(existing.map(image => image._id)));
    images.forEach(image => form.append('images', image));
    request(waste ? 'put' : 'post', waste ? '/waste/' + waste._id : '/waste', form, saved => navigate('/app/customer/waste/' + saved._id));
  }
  if (!editable) return <Empty>Only unassigned waste can be edited.</Empty>;
  if (!categories.length) return <Empty>No active waste categories are available yet.</Empty>;
  return <form className="surface form-panel wide-form" onSubmit={submit}>
    <div className="form-grid">
      <Select name="categoryId" label="Waste category" blank="Choose a category" defaultValue={waste?.categoryId?._id || ''} options={categoryOptions(categories)} required />
      <Input name="productName" label="Product name" defaultValue={waste?.productName} maxLength={120} required />
      <Input name="brand" label="Brand" defaultValue={waste?.brand} />
      <Input name="model" label="Model name" defaultValue={waste?.model} />
      <Input name="quantity" label="Quantity" type="number" min="1" max="10000" defaultValue={waste?.quantity ?? 1} required />
      <Input name="estimatedWeight" label="Estimated total weight (kg)" type="number" min=".001" step=".001" defaultValue={waste?.estimatedWeight} required />
      <Select name="condition" label="Product condition" defaultValue={waste?.condition} options={conditions} required />
      <Input name="age" label="Approximate age" placeholder="e.g. 4 years" defaultValue={waste?.age} />
    </div>
    <Textarea name="description" label="Description" defaultValue={waste?.description} />
    <Textarea name="remarks" label="Additional instructions" defaultValue={waste?.remarks} />
    <ImageUpload label="Waste images" selected={images} onChange={setImages} existing={existing} onRemoveExisting={image => setExisting(existing.filter(item => item._id !== image._id))} />
    <button className="button button-primary" disabled={busy}>{busy ? 'Saving waste…' : waste ? 'Save changes' : 'Register waste'}</button>
  </form>;
}

export function SchedulePickup() {
  const [selected, setSelected] = useState([]);
  const { user } = useApp();
  const { busy, request } = useAction();
  const navigate = useNavigate();

  function submit(event) {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    request('post', '/pickups', { ...values, wasteIds: selected, pickupAddress: addressValues(values) }, pickup => navigate('/app/customer/pickups/' + pickup._id));
  }

  return <>
    <Header title="Schedule Pickup" description="Choose your waste items and a preferred doorstep collection time."><Link to="/app/customer/waste/new" className="button button-outline">Register another item</Link></Header>
    <Panel title={'Available waste · ' + selected.length + ' selected'}>
      <Paginated endpoint="/waste/my-waste" params={{ available: 'true' }} searchPlaceholder="Search available waste" empty="There are no unassigned items ready for pickup." columns={[
        ['Select', item => <input type="checkbox" aria-label={'Select ' + item.productName} checked={selected.includes(item._id)} disabled={selected.length >= 30 && !selected.includes(item._id)} onChange={event => setSelected(event.target.checked ? [...selected, item._id] : selected.filter(id => id !== item._id))} />],
        ['Product', 'productName'], ['Category', item => item.categoryId?.name], ['Estimated weight', item => formatNumber(item.estimatedWeight) + ' kg']
      ]} />
    </Panel>
    <form className="surface form-panel wide-form" onSubmit={submit}>
      <h2>Pickup details</h2>
      <div className="form-grid"><Input name="customerName" label="Customer name" defaultValue={user.name} maxLength={100} required /><Input name="contactNumber" label="Contact number" type="tel" defaultValue={user.mobile} required /></div>
      <AddressFields value={user.address} />
      <div className="form-grid"><Input name="preferredDate" type="date" label="Preferred pickup date" min={today()} required /><Select name="preferredTime" label="Preferred time slot" options={slots} required /></div>
      <Textarea name="remarks" label="Additional instructions" />
      <button className="button button-primary" disabled={busy || !selected.length}><CalendarDays size={17} /> {busy ? 'Scheduling…' : 'Request pickup'}</button>
    </form>
  </>;
}
