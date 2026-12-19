import { useState } from 'react'

const links = [
  ['Services', '#categories'],
  ['For professionals', '#how-it-works'],
  ['Roadside help', '#roadside'],
]

export default function Header() {
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <header className="site-header">
      <nav className="navbar navbar-expand-lg container-xl" aria-label="Main navigation">
        <a className="navbar-brand brand-mark" href="#top" aria-label="FixIt home">
          <span className="brand-icon"><i className="bi bi-tools" aria-hidden="true" /></span>
          Fix<span>It</span>
        </a>
        <button className="navbar-toggler" type="button" aria-label="Toggle navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
          <i className={`bi ${menuOpen ? 'bi-x-lg' : 'bi-list'}`} aria-hidden="true" />
        </button>
        <div className={`collapse navbar-collapse ${menuOpen ? 'show' : ''}`}>
          <ul className="navbar-nav mx-auto gap-lg-4">
            {links.map(([label, href]) => <li className="nav-item" key={label}><a className="nav-link" href={href} onClick={() => setMenuOpen(false)}>{label}</a></li>)}
          </ul>
          <div className="nav-actions d-flex align-items-center gap-3">
            <a className="nav-login" href="#footer">Log in</a>
            <a className="btn btn-dark-blue btn-sm" href="#join">Join as a pro <i className="bi bi-arrow-up-right ms-1" aria-hidden="true" /></a>
          </div>
        </div>
      </nav>
    </header>
  )
}
