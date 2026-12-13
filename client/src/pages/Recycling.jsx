import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { DataState, Details, formatDate, formatNumber, formValues, Header, ImageUpload, Input, Paginated, Panel, Pictures, Status, Textarea, useAction, useData } from '../components/UI';

export function RecyclingList({ title, status, admin = false }) {
  const [query] = useSearchParams();
  const pickupId = query.get('pickupId');
  return <>
    <Header title={title} description="Review receipt details, progress and verified recycling outcomes." />
    <Paginated endpoint={admin ? '/admin/recycling' : '/recycler/records'} params={{ ...(status ? { status } : {}), ...(pickupId ? { pickupId } : {}) }}
      searchPlaceholder="Search waste, tracking ID or centre" filters={[...(!status ? [['status', 'Status', ['Received', 'In Progress', 'Completed']]] : []), ['from', 'From'], ['to', 'To']]}
      columns={[
        ['Waste', record => <Link className="text-link" to={'/app/' + (admin ? 'admin' : 'recycler') + '/records/' + record._id}>{record.wasteId?.productName || 'Open record'}</Link>],
        ['Pickup', record => record.pickupId?.trackingId], ['Received weight', record => formatNumber(record.receivedWeight) + ' kg'],
        ['Recycled weight', record => formatNumber(record.recycledWeight) + ' kg'], ['Centre', record => record.recyclingCentreId?.name],
        ['Status', record => <Status value={record.status} />], ['Received', record => formatDate(record.createdAt)]
      ]}
    />
  </>;
}

export function RecyclingDetail({ admin = false }) {
  const { id } = useParams();
  const base = '/app/' + (admin ? 'admin' : 'recycler');
  const resource = useData((admin ? '/admin/recycling/' : '/recycler/records/') + id);
  const { busy, request } = useAction();
  const [proof, setProof] = useState([]);
  const endpoint = '/recycler/records/' + id;

  return <DataState resource={resource}>{record => <>
    <Header title={record.wasteId?.productName || 'Recycling record'} description={'Recycling record ' + record._id}>
      <Link className="button button-outline" to={base + '/pickups/' + record.pickupId?._id}>Open pickup</Link>
    </Header>
    <div className="dashboard-grid"><Panel title="Recycling details"><Details items={[
      ['Status', <Status value={record.status} />], ['Centre', record.recyclingCentreId?.name], ['Recycler', record.recyclerId?.name],
      ['Verified collection weight', formatNumber(record.wasteId?.verifiedWeight) + ' kg'], ['Received weight', formatNumber(record.receivedWeight) + ' kg'],
      ['Recycled weight', formatNumber(record.recycledWeight) + ' kg'], ['Rejected weight', formatNumber(record.rejectedWeight) + ' kg'],
      ['Items recycled', record.recycledQuantity],
      ['Method', record.recyclingMethod || '—'], ['Recovered materials', record.recoveredMaterials || '—'],
      ['Completed', formatDate(record.recyclingDate)], ['Reward points', record.rewardPoints], ['Progress', record.progress || '—'],
      ['Discrepancy', record.discrepancy || '—'], ['Remarks', record.remarks || '—']
    ]} /></Panel><Panel title="Receipt and recycling proof"><Pictures images={[...record.receiptProof, ...record.proofImages]} />{!record.receiptProof.length && !record.proofImages.length && <p className="small-note">No proof images attached.</p>}</Panel></div>
    {!admin && record.status === 'Received' && <Panel title="Start recycling"><form className="form-stack" onSubmit={event => { event.preventDefault(); request('put', endpoint + '/start', formValues(event.currentTarget), resource.reload); }}><Textarea label="Initial progress (optional)" name="progress" /><button className="button button-primary" disabled={busy}>Start recycling</button></form></Panel>}
    {!admin && record.status === 'In Progress' && <div className="dashboard-grid">
      <Panel title="Update progress"><form className="form-stack" onSubmit={event => { event.preventDefault(); request('put', endpoint + '/progress', formValues(event.currentTarget), resource.reload); }}><Textarea label="Progress" name="progress" defaultValue={record.progress} required /><button className="button button-outline" disabled={busy}>Save progress</button></form></Panel>
      <Panel title="Complete recycling"><form className="form-stack" onSubmit={event => {
        event.preventDefault();
        if (!window.confirm('Complete recycling and credit eligible points?')) return;
        const form = new FormData(event.currentTarget);
        proof.forEach(image => form.append('proof', image));
        request('put', endpoint + '/complete', form, resource.reload);
      }}>
        <div className="form-grid"><Input name="recycledWeight" label="Recycled weight (kg)" type="number" step=".001" min="0" max={record.receivedWeight} defaultValue={record.receivedWeight} required /><Input name="rejectedWeight" label="Rejected weight (kg)" type="number" step=".001" min="0" max={record.receivedWeight} defaultValue="0" required /></div>
        <Input name="recycledQuantity" label="Recycled item quantity" type="number" min="0" max={record.wasteId?.verifiedQuantity} defaultValue={record.wasteId?.verifiedQuantity} />
        <Input label="Recycling method" name="recyclingMethod" /><Input label="Recovered materials" name="recoveredMaterials" /><Textarea label="Remarks" name="remarks" />
        <ImageUpload selected={proof} onChange={setProof} label="Recycling proof" /><button className="button button-primary" disabled={busy}>{busy ? 'Completing…' : 'Complete recycling'}</button>
      </form></Panel>
    </div>}
  </>}</DataState>;
}
