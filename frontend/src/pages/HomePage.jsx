import { useNavigate } from "react-router-dom";
import Header from "../components/Header.jsx";
import Hero from "../components/Hero.jsx";
import Footer from "../components/Footer.jsx";
import {
  CallToAction,
  Categories,
  FeaturedPros,
  HowItWorks,
  Reviews,
  Roadside,
  WhyChoose,
} from "../components/HomeSections.jsx";

export default function HomePage() {
  const navigate = useNavigate();
  function searchServices(query) {
    navigate(`/services?q=${encodeURIComponent(query)}`);
  }
  return (
    <>
      <Header />
      <main>
        <Hero onSearch={searchServices} />
        <Categories />
        <FeaturedPros />
        <HowItWorks />
        <WhyChoose />
        <Roadside />
        <Reviews />
        <CallToAction />
      </main>
      <Footer />
    </>
  );
}
