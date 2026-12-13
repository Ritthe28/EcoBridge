import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useParams } from 'react-router-dom';
import { ArrowDown, ArrowRight, ArrowUpRight, Check, ChevronDown, CircleHelp, ClipboardList, Gift, Leaf, MapPin, Menu, PackageCheck, Recycle, Search, ShieldCheck, Sprout, Truck, Users, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { categoryList } from '../../../shared/catalogue';
import { api, getData, messageFor } from '../api';
import { useApp } from '../context/AppContext';
import { TrackingTimeline } from '../components/TrackingTimeline';
import { Details, formatDate } from '../components/UI';

const nav = [['/', 'Home'], ['/about', 'About Us'], ['/#how-it-works', 'How It Works'], ['/categories', 'Waste Categories'], ['/rewards', 'Rewards'], ['/centres', 'Recycling Centres'], ['/contact', 'Contact']];
const stats = [
  ['users', 'Registered users', Users], ['pickups', 'Completed pickups', Truck],
  ['weight', 'E-waste recycled', Recycle], ['points', 'Reward points issued', Gift], ['centres', 'Active recycling centres', MapPin]
];
const process = [
  ['Register your items', 'Tell us what you’re recycling and add a photo of each device.', ClipboardList],
  ['Book a pickup', 'Pick a date and time for doorstep collection.', Truck],
  ['Hand over your e-waste', 'Your assigned collector checks and collects the items.', PackageCheck],
  ['Track every step', 'Follow your pickup all the way to the recycling centre.', Search],
  ['Earn rewards', 'Get points based on the type and weight of verified recycled waste.', Gift]
];
const questions = [
  ['What electronics can I recycle?', 'You can register phones, laptops, batteries, cables, televisions and more. Check Waste Categories and the accepted items at your local centre.'],
  ['How do I track my pickup?', 'Use the tracking ID in your pickup details or scan the QR code. Your signed-in dashboard includes the full history and assignment details.'],
  ['How are reward points calculated?', 'EcoBridge multiplies the verified recycled weight of each item by its category’s points-per-kilogram rate and rounds to the nearest whole point.'],
  ['What should I do with personal data on my device?', 'Back up anything you need, sign out of accounts and remove personal data before handing over your device.'],
  ['Can I reschedule my pickup?', 'Open My Pickups to change your preferred date or slot before the assigned collector goes out for pickup.']
];

export function Brand() {
  return <Link to="/" className="brand" aria-label="EcoBridge home"><span className="brand-mark"><Leaf size={21} strokeWidth={2.4} /></span><span>Eco<span className="brand-accent">Bridge</span></span></Link>;
}

export function PublicLayout() {
  const [menu, setMenu] = useState(false);
  const location = useLocation();
  const { user } = useApp();

  useEffect(() => {
    setMenu(false);
    if (location.hash) requestAnimationFrame(() => document.getElementById(location.hash.slice(1))?.scrollIntoView());
    else window.scrollTo(0, 0);
  }, [location.pathname, location.hash]);

  return <>
    <header className="site-header">
      <div className="site-shell header-inner">
        <Brand />
        <button className="icon-button mobile-toggle" type="button" onClick={() => setMenu(!menu)} aria-label={menu ? 'Close navigation' : 'Open navigation'} aria-expanded={menu}>{menu ? <X /> : <Menu />}</button>
        <nav className={'site-nav ' + (menu ? 'open' : '')} aria-label="Main navigation">
          {nav.map(([path, label]) => path.includes('#') ? <Link key={path} to={path}>{label}</Link> : <NavLink key={path} to={path} end>{label}</NavLink>)}
          <div className="header-actions">
            {user ? <Link to={'/app/' + user.role} className="button button-primary">Dashboard</Link> : <><Link to="/login" className="login-link">Log in</Link><Link to="/register" className="button button-primary">Register <ArrowUpRight size={15} /></Link></>}
          </div>
        </nav>
      </div>
    </header>
    <Outlet />
    <footer className="site-footer">
      <div className="site-shell">
        <div className="footer-grid">
          <div><Brand /><p>Responsible electronics recycling, from your doorstep to a verified recycling centre.</p></div>
          <div><h3>Explore</h3><Link to="/categories">Waste categories</Link><Link to="/centres">Recycling centres</Link><Link to="/rewards">Rewards</Link></div>
          <div><h3>Help</h3><Link to="/track">Track a pickup</Link><Link to="/contact">Contact us</Link><Link to="/#faq">FAQs</Link></div>
          <div><h3>EcoBridge</h3><Link to="/about">About us</Link><Link to="/privacy">Privacy policy</Link><Link to="/terms">Terms and conditions</Link></div>
        </div>
        <div className="footer-bottom">© {new Date().getFullYear()} EcoBridge</div>
      </div>
    </footer>
  </>;
}

function SectionHeading({ label, title, children }) {
  return <div className="section-heading"><p className="eyebrow">{label}</p><h2>{title}</h2>{children && <p>{children}</p>}</div>;
}

function PlatformStats() {
  const [data, setData] = useState(undefined);
  useEffect(() => { getData('/public/statistics').then(setData).catch(() => setData(null)); }, []);
  return <section className="stats-band" aria-label="Platform statistics">
    <div className="site-shell stats-layout">
      {stats.map(([key, label, Icon]) => <div key={key} className="stat-block">
        <div className="stat-icon"><Icon size={19} strokeWidth={1.8} /></div>
        <div><strong>{data ? new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(data[key]) + (key === 'weight' ? ' kg' : '') : '—'}</strong><span>{label}</span></div>
      </div>)}
    </div>
    {data === null && <p className="stats-message">Live platform statistics are temporarily unavailable.</p>}
  </section>;
}

function CategoryCards({ limit }) {
  const [categories, setCategories] = useState(null);
  useEffect(() => { getData('/public/categories').then(setCategories).catch(() => setCategories(categoryList)); }, []);
  if (!categories) return <div className="public-empty" role="status">Loading waste categories…</div>;
  if (!categories.length) return <div className="public-empty">No waste categories are currently listed.</div>;
  return <div className="category-grid">
    {categories.slice(0, limit || categories.length).map(category => {
      const example = categoryList.find(item => item.name === category.name);
      return <article className="category-card" key={category._id || category.name}>
        <div className="category-image">{category.image?.url || example ? <img loading="lazy" src={category.image?.url || example.image.url} alt={category.name} /> : <Recycle size={36} />}</div>
        <div className="category-copy"><h3>{category.name}</h3><p>{category.description}</p><span><Check size={14} /> {category.acceptedItems.join(', ')}</span></div>
      </article>;
    })}
  </div>;
}

function HowItWorks() {
  return <section id="how-it-works" className="site-shell public-section process-section">
    <SectionHeading label="How it works" title="Recycling made simple">From registering your devices to earning rewards, we’ll guide you through each step.</SectionHeading>
    <div className="process-grid">
      {process.map(([title, description, Icon]) => <article className="process-card" key={title}><div className="process-icon"><Icon size={24} strokeWidth={1.65} /></div><h3>{title}</h3><p>{description}</p></article>)}
    </div>
  </section>;
}

function Centres({ preview = false }) {
  const [centres, setCentres] = useState();
  const [filter, setFilter] = useState('');
  useEffect(() => { getData('/public/centres').then(setCentres).catch(() => setCentres(null)); }, []);
  const visible = centres?.filter(centre => [centre.name, centre.address.city, centre.address.district, centre.address.state].join(' ').toLowerCase().includes(filter.toLowerCase()));
  return <section className="site-shell public-section">
    <SectionHeading label="Recycling partners" title="Find a recycling centre">Explore centres approved by EcoBridge and see what they accept.</SectionHeading>
    {!preview && <label className="public-search"><Search size={18} /><input value={filter} onChange={event => setFilter(event.target.value)} placeholder="Search by centre or city" /></label>}
    {visible?.length ? <div className="centre-grid">{visible.slice(0, preview ? 3 : undefined).map(centre => <article className="surface centre-card" key={centre._id}>
      <ShieldCheck className="text-green-700" size={27} /><h3>{centre.name}</h3><p>{[centre.address.address, centre.address.city, centre.address.state, centre.address.pinCode].filter(Boolean).join(', ')}</p>
      <p>{centre.acceptedCategories.map(category => category.name).join(', ') || 'Contact the centre for accepted items.'}</p>
      {centre.operatingHours && <p>{centre.operatingHours}</p>}
      <a href={'tel:' + centre.mobile}>{centre.mobile}</a><a href={'mailto:' + centre.email}>{centre.email}</a><span className="status green">EcoBridge approved</span>
    </article>)}</div> : <div className="public-empty">{centres === undefined ? 'Loading recycling centres…' : centres === null ? 'The centre directory is temporarily unavailable.' : 'No recycling centres found.'}</div>}
  </section>;
}

function AboutContent() {
  return <div className="about-content">
    <p>E-waste is discarded electronic equipment, including old phones, computers, TVs, batteries and cables. It can contain valuable materials as well as substances that harm people or contaminate soil and water when handled improperly. <a className="source-link" href="https://www.who.int/news-room/fact-sheets/detail/electronic-waste-(e-waste)">World Health Organization</a></p>
    <p>Recycling through a suitable facility helps recover materials and reduces the need for new raw resources. EcoBridge connects households and businesses to collectors and recycling centres, with pickup tracking and rewards based on verified recycling records. <a className="source-link" href="https://www.epa.gov/recycle/electronics-donation-and-recycling">U.S. Environmental Protection Agency</a></p>
    <div className="about-benefits"><span><ShieldCheck size={20} /> Verified recycling records</span><span><Truck size={20} /> Doorstep collection</span><span><Sprout size={20} /> Materials kept in use</span></div>
  </div>;
}

export function Home() {
  const { user } = useApp();
  const pickupLink = user ? user.role === 'customer' ? '/app/customer/schedule' : '/app/' + user.role : '/register';
  return <main>
    <section className="hero">
      <div className="site-shell hero-grid">
        <div className="hero-copy">
          <p className="eyebrow hero-eyebrow"><Leaf size={15} /> Responsible electronics recycling</p>
          <h1>Recycle Today,<br /><em>Protect Tomorrow.</em></h1>
          <p className="hero-description">Dispose of your electronic waste responsibly, earn rewards, and contribute to a cleaner and more sustainable environment.</p>
          <div className="hero-actions"><Link className="button button-primary" to={pickupLink}>Schedule a Pickup <ArrowRight size={17} /></Link><Link className="button button-outline" to="/#how-it-works">Learn More <ArrowDown size={16} /></Link></div>
          <Link to="/track" className="text-link hero-track">Already have a pickup? <strong>Track it here <ArrowUpRight size={14} /></strong></Link>
        </div>
        <div className="hero-visual">
          <img src="/images/recycling-workshop.webp" alt="Recycling technician examining a circuit board at an electronics workbench" fetchPriority="high" />
          <Link className="hero-caption" to="/centres"><span><MapPin size={20} /></span><div><strong>Find a recycling centre</strong><small>See location and accepted items</small></div></Link>
        </div>
      </div>
    </section>
    <PlatformStats />
    <HowItWorks />
    <section className="category-section"><div className="site-shell public-section">
      <div className="section-row"><SectionHeading label="Waste categories" title="What you can recycle">Find the right category for your old electronics.</SectionHeading><Link className="button button-outline" to="/categories">All categories <ArrowRight size={16} /></Link></div>
      <CategoryCards />
    </div></section>
    <section className="site-shell public-section awareness-section">
      <div className="awareness-art"><img src="/images/categories/components.webp" alt="Printed circuit board and electronic components" loading="lazy" /></div>
      <div><SectionHeading label="About EcoBridge" title="Keep useful materials out of the waste stream" /><AboutContent /><Link to="/about" className="text-link">More about EcoBridge <ArrowUpRight size={15} /></Link></div>
    </section>
    <section className="site-shell"><div className="reward-banner"><div><p className="eyebrow"><Gift size={17} /> Rewards</p><h2>Earn points for recycling.</h2><p>Verified recycling adds points to your EcoBridge wallet. Use them to redeem demo vouchers and sustainability rewards.</p></div><Link className="button button-light" to="/rewards">Explore rewards <ArrowRight size={17} /></Link></div></section>
    <Centres preview />
    <section className="site-shell public-section demo-testimonials">
      <SectionHeading label="Demo testimonials" title="What a pickup can look like" />
      <div className="dashboard-grid">
        <blockquote className="surface form-panel"><p>“I scheduled a pickup for an old laptop and checked the recycling status from my dashboard.”</p><cite>Example customer from Pune</cite></blockquote>
        <blockquote className="surface form-panel"><p>“The pickup record showed the items, collection address and the centre I needed to deliver them to.”</p><cite>Example collector from Nashik</cite></blockquote>
      </div>
    </section>
    <section id="faq" className="faq-section"><div className="site-shell public-section faq-grid"><SectionHeading label="FAQs" title="Frequently asked questions">Need a hand? Send us a message through the contact page.</SectionHeading><div>{questions.map(([question, answer]) => <details className="faq-item" key={question}><summary>{question}<ChevronDown size={18} /></summary><p>{answer}</p></details>)}</div></div></section>
    <ContactPage embedded />
  </main>;
}

function PageHeading({ label, title, children }) {
  return <div className="page-intro"><div className="site-shell"><SectionHeading label={label} title={title}>{children}</SectionHeading></div></div>;
}

export function AboutPage() {
  return <main><PageHeading label="About us" title="A simpler way to recycle electronics">EcoBridge brings customers, collectors and recycling centres together.</PageHeading><section className="site-shell public-section awareness-section"><img className="rounded-2xl" src="/images/recycling-workshop.webp" alt="Electronics recycling workshop" /><AboutContent /></section><HowItWorks /></main>;
}

export function CategoriesPage() {
  return <main><PageHeading label="Waste categories" title="What you can recycle">Browse accepted electronics before registering your waste.</PageHeading><section className="site-shell public-section"><CategoryCards /></section></main>;
}

export function CentresPage() {
  return <main><Centres /></main>;
}

export function PublicRewards() {
  const [rewards, setRewards] = useState();
  const { user } = useApp();
  useEffect(() => { getData('/rewards').then(data => setRewards(data.items)).catch(() => setRewards(null)); }, []);
  return <main><PageHeading label="EcoBridge rewards" title="Put your recycling points to use">Earn points from verified recycled weight and redeem them for available demo rewards.</PageHeading>
    <section className="site-shell public-section">
      {rewards?.length ? <div className="category-grid">{rewards.map(reward => <article className="surface reward-card" key={reward._id}>{reward.image?.url ? <img src={reward.image.url} alt="" /> : <Gift size={29} />}<span className="status green">Demo reward</span><h3>{reward.name}</h3><p>{reward.description}</p><strong>{reward.requiredPoints} points</strong><Link to={user?.role === 'customer' ? '/app/customer/rewards' : user ? '/app/' + user.role : '/login'} className="button button-outline">Open rewards</Link></article>)}</div> : <div className="public-empty">{rewards === undefined ? 'Loading rewards…' : rewards === null ? 'The reward catalogue is temporarily unavailable.' : 'No rewards are currently available.'}</div>}
    </section>
  </main>;
}

export function ContactPage({ embedded = false }) {
  const [sending, setSending] = useState(false);
  const [contactEmail, setContactEmail] = useState('');
  useEffect(() => { getData('/public/settings').then(settings => setContactEmail(settings.contactEmail)).catch(() => {}); }, []);
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    setSending(true);
    try {
      await api.post('/public/contact', Object.fromEntries(new FormData(form)));
      form.reset();
      toast.success('Your message was sent.');
    } catch (error) { toast.error(messageFor(error)); }
    finally { setSending(false); }
  }
  const form = <section className="site-shell public-section contact-grid"><div><SectionHeading label="Contact" title="How can we help?">Get in touch about a pickup, recycling centre or EcoBridge account.</SectionHeading><p className="contact-note"><CircleHelp size={19} /> Signed-in customers can follow replies in Support.</p>{contactEmail && <a className="text-link mt-3" href={'mailto:' + contactEmail}>{contactEmail}</a>}</div>
    <form className="surface form-panel" onSubmit={submit}><div className="form-grid"><label>Your name<input name="name" autoComplete="name" maxLength={100} required /></label><label>Email address<input type="email" name="email" autoComplete="email" required /></label></div><label>Subject<input name="subject" maxLength={140} required /></label><label>Message<textarea name="description" rows={4} required /></label><button className="button button-primary" disabled={sending}>{sending ? 'Sending…' : 'Send message'} <ArrowRight size={16} /></button></form>
  </section>;
  return embedded ? form : <main>{form}</main>;
}

export function PublicTracking({ certificate = false }) {
  const params = useParams();
  const identifier = certificate ? params.certificateId : params.trackingId;
  const [code, setCode] = useState(identifier || '');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function lookup(value) {
    setBusy(true);
    setError('');
    setData(null);
    try { setData(await getData((certificate ? '/certificates/verify/' : '/tracking/') + encodeURIComponent(value.trim().toUpperCase()))); }
    catch (requestError) { setError(messageFor(requestError)); }
    finally { setBusy(false); }
  }
  useEffect(() => { setCode(identifier || ''); if (identifier) lookup(identifier); }, [identifier, certificate]);
  return <main><PageHeading label={certificate ? 'Recycling acknowledgement' : 'Pickup tracking'} title={certificate ? 'Verify an acknowledgement' : 'Track your e-waste'}>{certificate ? 'Enter the certificate ID shown on your EcoBridge acknowledgement.' : 'Enter the tracking ID from your pickup details.'}</PageHeading>
    <section className="site-shell public-section tracking-public">
      <form className="surface form-panel" onSubmit={event => { event.preventDefault(); lookup(code); }}><label>{certificate ? 'Certificate ID' : 'Tracking ID'}<input value={code} onChange={event => setCode(event.target.value)} placeholder={certificate ? 'ECO-CERT-…' : 'ECO-…'} required /></label><button className="button button-primary" disabled={busy}><Search size={17} /> {busy ? 'Checking…' : 'Check status'}</button></form>
      {error && <p className="error-box" role="alert">{error}</p>}
      {data && (certificate ? <div className="surface form-panel"><p className="status green"><ShieldCheck size={16} /> Verified EcoBridge acknowledgement</p><h2>{data.certificateId}</h2><p>{data.recycledWeight} kg recycled on {formatDate(data.issuedAt)} at {data.centreName}.</p><p>{data.categories.join(', ')}</p></div> : <div className="surface form-panel"><h2>{data.trackingId}</h2><Details items={[
        ['Current status', data.status], ['Expected pickup', formatDate(data.scheduledDate || data.preferredDate)],
        ['Actual collection', formatDate(data.collectedAt)], ['Recycling complete', formatDate(data.completedAt)]
      ]} /><TrackingTimeline pickup={data} /></div>)}
    </section>
  </main>;
}

export function LegalPage({ privacy = false }) {
  return <main><PageHeading label="EcoBridge" title={privacy ? 'Privacy policy' : 'Terms and conditions'} /><section className="site-shell public-section legal-copy">
    {privacy ? <><h2>Information you provide</h2><p>EcoBridge stores account, pickup, waste, reward and support information so it can coordinate collection and record recycling. Assigned collectors and centres can see the pickup information needed for their work.</p><h2>Public tracking and verification</h2><p>Public tracking displays status history and dates. Certificate verification shows the issuing centre, recycled categories and weight. Account details, pickup addresses and private verification documents require authorized access.</p><h2>Privacy requests</h2><p>Contact support for requests about your data.</p></> : <><h2>Scheduling and collecting waste</h2><p>Provide accurate information about the items, their condition and your pickup location. Collection depends on the assigned collector’s availability and the centre’s accepted categories.</p><h2>Rewards and acknowledgements</h2><p>Reward points have no cash value. Demo rewards are for demonstration. EcoBridge acknowledgements record recycling activity in this application.</p></>}
  </section></main>;
}
