import { useState } from 'react'
import { Route, Routes } from 'react-router-dom'
import Header from './components/Header.jsx'
import Hero from './components/Hero.jsx'
import Footer from './components/Footer.jsx'
import { CallToAction, Categories, FeaturedPros, HowItWorks, Reviews, Roadside } from './components/HomeSections.jsx'
import './App.css'

function HomePage() {
  const [serviceQuery, setServiceQuery] = useState('')
  return <><Header /><main><Hero onSearch={setServiceQuery} /><Categories /><FeaturedPros serviceQuery={serviceQuery} /><HowItWorks /><Roadside /><Reviews /><CallToAction /></main><Footer /></>
}

export default function App() {
  return <Routes><Route path="*" element={<HomePage />} /></Routes>
}
