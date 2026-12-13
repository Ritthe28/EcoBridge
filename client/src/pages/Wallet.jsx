import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, Gift, Wallet as WalletIcon } from 'lucide-react';
import { DataState, Details, formatDate, formatNumber, Header, Paginated, Panel, Stats, Status, transactionTypes, useAction, useData } from '../components/UI';
import { TransactionTable } from './Overview';

export function WalletPage() {
  const resource = useData('/wallet');
  return <>
    <Header title="My Wallet" description="Review your available points and rewards activity."><Link className="button button-primary" to="/app/customer/rewards"><Gift size={17} /> Browse rewards</Link></Header>
    <DataState resource={resource}>{data => <>
      <Stats items={[
        ['Available points', data.wallet.balance, WalletIcon], ['Lifetime recycling points', data.wallet.totalEarned, ArrowDownLeft], ['Total redeemed points', data.wallet.totalRedeemed, ArrowUpRight]
      ]} />
      <Panel title="Recent transactions"><TransactionTable items={data.recentTransactions} /><Link className="text-link" to="/app/customer/transactions">View all transactions <ArrowUpRight size={15} /></Link></Panel>
      <Panel title="Available rewards">{data.rewards.length ? <div className="wallet-reward-list">{data.rewards.map(reward => <Link className="text-link" to="/app/customer/rewards" key={reward._id}><Gift size={18} />{reward.name} · {formatNumber(reward.requiredPoints)} points</Link>)}</div> : <p className="small-note">No rewards are currently in stock.</p>}</Panel>
    </>}</DataState>
  </>;
}

export function RewardsPage() {
  const resource = useData('/wallet');
  const [refresh, setRefresh] = useState(0);
  const [voucher, setVoucher] = useState(null);
  const { busy, request } = useAction();
  return <>
    <Header title="Reward Catalogue" description="Redeem EcoBridge points for available demonstration rewards."><Link className="button button-outline" to="/app/customer/redemptions">My redemptions</Link></Header>
    <DataState resource={resource}>{data => <>
      <div className="surface rewards-balance"><WalletIcon size={23} /><strong>{formatNumber(data.wallet.balance)} points available</strong></div>
      {voucher && <Panel title="Demo reward redeemed"><Details items={[
        ['Reward', voucher.rewardName], ['Voucher code', <strong className="voucher-code">{voucher.voucherCode}</strong>], ['Points spent', formatNumber(voucher.pointsUsed)], ['Expiry', formatDate(voucher.expiryDate)]
      ]} /></Panel>}
      <Paginated endpoint="/rewards" params={{ limit: 12 }} refresh={refresh} empty="No rewards are currently available." render={rewards => <div className="category-grid">{rewards.map(reward =>
        <article key={reward._id} className="surface reward-card">
          {reward.image?.url ? <img src={reward.image.url} alt="" /> : <Gift size={28} />}<span className="status green">Demo reward</span>
          <h3>{reward.name}</h3><p>{reward.description}</p><strong>{formatNumber(reward.requiredPoints)} points</strong>
          <p>{reward.availableQuantity} available{reward.expiryDate ? ' · Expires ' + formatDate(reward.expiryDate) : ''}</p>
          <details><summary>Terms and conditions</summary><p>{reward.terms}</p></details>
          <button className="button button-primary mt-auto" type="button" disabled={busy || reward.availableQuantity < 1 || data.wallet.balance < reward.requiredPoints}
            onClick={() => {
              if (window.confirm('Redeem ' + reward.name + ' for ' + reward.requiredPoints + ' points?')) request('post', '/rewards/' + reward._id + '/redeem', {}, result => {
                setVoucher(result); resource.reload(); setRefresh(value => value + 1); window.scrollTo(0, 0);
              });
            }}>{reward.availableQuantity < 1 ? 'Sold out' : data.wallet.balance < reward.requiredPoints ? 'Not enough points' : 'Redeem reward'}</button>
        </article>)}</div>} />
    </>}</DataState>
  </>;
}

export function Transactions({ admin = false }) {
  return <>
    <Header title={admin ? 'Wallet Transactions' : 'Transaction History'} description="Review credits, debits and their references.">
      {admin && <Link to="/app/admin/customers" className="button button-outline">Find a customer wallet</Link>}
    </Header>
    <Paginated endpoint={admin ? '/admin/transactions' : '/wallet/transactions'} searchPlaceholder="Search reference or description" filters={[
      ['direction', 'Direction', ['credit', 'debit']], ['type', 'Transaction type', transactionTypes], ['from', 'From'], ['to', 'To']
    ]} columns={[
      ['Reference', item => admin ? item.transactionReference : <Link to={'/app/customer/transactions/' + item._id} className="text-link">{item.transactionReference}</Link>],
      ...(admin ? [['Customer', item => <Link to={'/app/admin/users/' + item.userId?._id} className="text-link">{item.userId?.name}</Link>]] : []),
      ['Transaction type', 'transactionType'], ['Description', 'description'],
      ['Points', item => <strong>{item.direction === 'credit' ? '+' : '−'}{formatNumber(item.points)}</strong>],
      ['Status', item => <Status value={item.status} />], ['Applied rate', item => item.appliedRewardRate == null ? '—' : item.appliedRewardRate + ' pts/kg'],
      ['Date', item => formatDate(item.createdAt)]
    ]} />
  </>;
}

export function TransactionDetails() {
  const { id } = useParams();
  const resource = useData('/wallet/transactions/' + id);
  return <DataState resource={resource}>{item => <>
    <Header title="Wallet Transaction" description={item.transactionReference}><Link className="button button-outline" to="/app/customer/transactions">All transactions</Link></Header>
    <Panel title={item.description}><Details items={[
      ['Type', item.transactionType], ['Direction', item.direction], ['Points', formatNumber(item.points)], ['Status', <Status value={item.status} />],
      ['Applied rate', item.appliedRewardRate == null ? '—' : item.appliedRewardRate + ' points/kg'], ['Date', formatDate(item.createdAt)],
      ['Reference type', item.referenceType || '—'], ['Related ID', item.referenceId || '—']
    ]} /></Panel>
  </>}</DataState>;
}

export function Redemptions({ admin = false }) {
  return <>
    <Header title={admin ? 'Reward Redemptions' : 'My Redemptions'} description="Review demo vouchers, dates and points spent." />
    <Paginated endpoint={admin ? '/admin/redemptions' : '/redemptions/my-redemptions'} searchPlaceholder="Search reward or voucher code" filters={[['from', 'From'], ['to', 'To']]} columns={[
      ['Redemption ID', '_id'], ['Reward', 'rewardName'], ...(admin ? [['Customer', item => item.userId?.name]] : []), ['Points spent', 'pointsUsed'],
      ['Voucher code', item => <span className="voucher-code">{item.voucherCode}</span>], ['Redeemed', item => formatDate(item.redemptionDate)],
      ['Expires', item => formatDate(item.expiryDate)], ['Status', item => <Status value={item.expiryDate && new Date(item.expiryDate) < new Date() ? 'Expired' : item.status} />]
    ]} empty="No redemptions yet." />
  </>;
}
