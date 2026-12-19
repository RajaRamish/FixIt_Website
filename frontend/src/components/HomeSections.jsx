const categories = [
  { title: 'Plumbing', icon: 'bi-wrench-adjustable', detail: 'Leaks, repairs & installs' },
  { title: 'Electrical', icon: 'bi-lightning-charge', detail: 'Wiring, lighting & more' },
  { title: 'Cleaning', icon: 'bi-stars', detail: 'A fresh start, every time' },
  { title: 'Handyman', icon: 'bi-hammer', detail: 'The little jobs, handled' },
  { title: 'Heating & AC', icon: 'bi-thermometer-half', detail: 'Comfort in every season' },
  { title: 'Moving', icon: 'bi-box-seam', detail: 'Your next chapter, easier' },
]

const pros = [
  { name: 'Marco Rivera', trade: 'Master plumber', rating: '4.98', reviews: '246', image: 'photo-1621905251189-08b45d6a269e', tag: 'Top rated' },
  { name: 'Aisha Patel', trade: 'Residential electrician', rating: '4.96', reviews: '182', image: 'photo-1621905252507-b35492cc74b4', tag: 'Fast response' },
  { name: 'Jordan Kim', trade: 'Home repair specialist', rating: '4.93', reviews: '138', image: 'photo-1504307651254-35680f356dfd', tag: 'Verified pro' },
]

export function StarRating() {
  return <span aria-label="5 out of 5 stars">{Array.from({ length: 5 }, (_, index) => <i className="bi bi-star-fill" aria-hidden="true" key={index} />)}</span>
}

const reviews = [
  { quote: 'Our water heater gave out on a Sunday. FixIt found us a great plumber who was here in under an hour.', name: 'Megan R.', location: 'Austin, TX', initials: 'MR' },
  { quote: 'Clear pricing, friendly service, and the job was done right the first time. Exactly what you hope for.', name: 'Daniel K.', location: 'Denver, CO', initials: 'DK' },
  { quote: 'I booked a cleaner in minutes and finally got my weekend back. I’ll absolutely use FixIt again.', name: 'Sofia L.', location: 'Tampa, FL', initials: 'SL' },
]

export function Categories() {
  return <section className="section-pad categories-section" id="categories"><div className="container-xl"><div className="section-heading"><div><span className="eyebrow">HELP FOR EVERY HOME</span><h2>What can we help <span>fix?</span></h2></div><a className="text-link" href="#featured">Explore all services <i className="bi bi-arrow-right" aria-hidden="true" /></a></div><div className="row g-3 g-lg-4">{categories.map((item) => <div className="col-6 col-md-4 col-lg-2" key={item.title}><a className="category-tile" href="#featured"><span className="category-icon"><i className={`bi ${item.icon}`} aria-hidden="true" /></span><strong>{item.title}</strong><small>{item.detail}</small></a></div>)}</div></div></section>
}

export function FeaturedPros({ serviceQuery = '' }) {
  const normalizedQuery = serviceQuery.toLowerCase()
  const matchingPros = normalizedQuery
    ? pros.filter((pro) => `${pro.trade} ${pro.name}`.toLowerCase().includes(normalizedQuery) || (normalizedQuery.includes('handyman') && pro.trade.includes('repair')))
    : pros
  return <section className="section-pad featured-section" id="featured"><div className="container-xl"><div className="section-heading"><div><span className="eyebrow">GOOD PEOPLE. GREAT WORK.</span><h2>{serviceQuery ? `Pros for ${serviceQuery}` : <>Meet your neighborhood <span>pros</span></>}</h2></div><a className="text-link" href="#categories">Browse all pros <i className="bi bi-arrow-right" aria-hidden="true" /></a></div><div className="row g-4">{matchingPros.length ? matchingPros.map((pro) => <article className="col-md-6 col-lg-4" key={pro.name}><div className="pro-card"><div className="pro-photo" style={{ backgroundImage: `url(https://images.unsplash.com/${pro.image}?auto=format&fit=crop&w=900&q=85)` }} role="img" aria-label={`${pro.name}, ${pro.trade}`}><span className="pro-tag"><i className="bi bi-patch-check-fill" aria-hidden="true" /> {pro.tag}</span><button className="save-pro" aria-label={`Save ${pro.name}`}><i className="bi bi-heart" aria-hidden="true" /></button></div><div className="pro-info"><div className="d-flex justify-content-between align-items-start"><div><h3>{pro.name}</h3><p>{pro.trade}</p></div><span className="rating"><i className="bi bi-star-fill" aria-hidden="true" /> {pro.rating}</span></div><div className="pro-meta"><span><i className="bi bi-chat-square-text" aria-hidden="true" /> {pro.reviews} reviews</span><span><i className="bi bi-geo-alt" aria-hidden="true" /> Nearby</span></div><a className="btn btn-outline-dark-blue w-100" href="#join">View profile <i className="bi bi-arrow-right ms-1" aria-hidden="true" /></a></div></div></article>) : <p className="col-12 no-results">No featured pros match that service yet. Try plumbing, electrical, or handyman.</p>}</div></div></section>
}

export function HowItWorks() {
  const steps = [
    { icon: 'bi-search', title: 'Tell us what you need', body: 'Choose a service and share a few details. It takes less than a minute.' },
    { icon: 'bi-person-check', title: 'Choose your pro', body: 'Compare trusted local professionals, reviews, and upfront estimates.' },
    { icon: 'bi-house-check', title: 'Get it taken care of', body: 'Book a time that works for you and enjoy a job well done.' },
  ]
  return <section className="section-pad process-section" id="how-it-works"><div className="container-xl"><div className="center-heading"><span className="eyebrow">EASY AS 1, 2, DONE</span><h2>Getting it fixed feels <span>good.</span></h2><p>Good help is closer than you think.</p></div><div className="row g-4 process-grid">{steps.map((step, index) => <div className="col-md-4" key={step.title}><div className="process-step"><span className="step-icon"><i className={`bi ${step.icon}`} aria-hidden="true" /></span><span className="step-number">0{index + 1}</span><h3>{step.title}</h3><p>{step.body}</p></div></div>)}</div></div></section>
}

export function Roadside() {
  return <section className="roadside-section" id="roadside"><div className="container-xl"><div className="roadside-panel"><div className="roadside-copy"><span className="eyebrow">HELP WHEN YOU NEED IT MOST</span><h2>Stranded? We’re already <span>on the way.</span></h2><p>Flat tire, dead battery, or an empty tank. Get dependable roadside help, wherever the road takes you.</p><a className="btn btn-light" href="#join">Get roadside help <i className="bi bi-arrow-up-right ms-2" aria-hidden="true" /></a><div className="roadside-note"><i className="bi bi-clock" aria-hidden="true" /> Available 24/7 in your area</div></div><div className="roadside-image" role="img" aria-label="Roadside assistance professional helping a driver"></div></div></div></section>
}

export function Reviews() {
  return <section className="section-pad review-section"><div className="container-xl"><div className="section-heading"><div><span className="eyebrow">KIND WORDS, REAL HOMES</span><h2>It feels good to have it <span>handled.</span></h2></div><div className="review-score"><strong>4.9</strong><span><StarRating /><small>From 12,000+ happy customers</small></span></div></div><div className="row g-4">{reviews.map((review) => <article className="col-md-4" key={review.name}><div className="review-card"><div className="review-stars"><StarRating /></div><blockquote>“{review.quote}”</blockquote><div className="review-author"><span className="avatar">{review.initials}</span><span><strong>{review.name}</strong><small>{review.location}</small></span><i className="bi bi-patch-check-fill ms-auto" aria-label="Verified customer" /></div></div></article>)}</div></div></section>
}

export function CallToAction() {
  return <section className="section-pad cta-section" id="join"><div className="container-xl"><div className="cta-panel"><div><span className="eyebrow">YOUR NEXT FIX STARTS HERE</span><h2>Life’s busy. Let’s make home <span>easier.</span></h2><p>Book a trusted local pro today.</p></div><a className="btn btn-light btn-lg" href="#top">Find a pro <i className="bi bi-arrow-right ms-2" aria-hidden="true" /></a></div></div></section>
}
