import useCommerce from '../utils/useCommerce';
import { getCanonicalAppUrl } from '../utils/urls';
import MarketingShell from '../components/marketing/MarketingShell';
import Hero from '../components/landing/Hero';
import Deployments from '../components/landing/Deployments';
import PlatformFeatures from '../components/landing/PlatformFeatures';
import Architecture from '../components/landing/Architecture';
import PricingTeaser from '../components/landing/PricingTeaser';
import SelfHosting from '../components/landing/SelfHosting';
import LandingFaq from '../components/landing/LandingFaq';
import FinalCta from '../components/landing/FinalCta';

export default function Landing() {
  const { cloud, billing } = useCommerce();
  const cloudStart = cloud ? getCanonicalAppUrl('v1') + '/register' : '/docs/deployment#cloud';

  return (
    <MarketingShell tone="hero" grid>
      <Hero cloudStart={cloudStart} />
      <Deployments cloudStart={cloudStart} />
      <PlatformFeatures />
      <Architecture />
      <PricingTeaser billing={billing} />
      <SelfHosting />
      <LandingFaq />
      <FinalCta cloudStart={cloudStart} />
    </MarketingShell>
  );
}
