import { Header, Footer, SiteAnimations } from '@/components/site';
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (<><SiteAnimations /><Header /><main>{children}</main><Footer /></>);
}
