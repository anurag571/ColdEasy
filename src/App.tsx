import React, { useEffect, useRef, useState } from 'react';
import { ThemeProvider } from './context/ThemeContext';
import { CartProvider } from './context/CartContext';
import { LanguageProvider } from './context/LanguageContext';
import { TopBar } from './components/TopBar';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { WaveDivider } from './components/WaveDivider';
import { CartDrawer } from './components/CartDrawer';
import { TrackingDebugPanel } from './components/TrackingDebugPanel';
import { WhatsAppFloatingButton } from './components/WhatsAppFloatingButton';
import { ThemeToggleFloatingButton } from './components/ThemeToggleFloatingButton';

import { HomePage } from './pages/HomePage';
import { ProductsListPage } from './pages/ProductsListPage';
import { ProductPage } from './pages/ProductPage';
import { SciencePage } from './pages/SciencePage';
import { ImpactPage } from './pages/ImpactPage';
import { CustomerStoryDetailPage } from './pages/CustomerStoryDetailPage';
import { DeploymentStoryPage } from './pages/DeploymentStoryPage';
import { AboutPage } from './pages/AboutPage';
import { ContactPage } from './pages/ContactPage';
import { LeadFormPage } from './pages/LeadFormPage';
import { CartPage } from './pages/CartPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { OrderConfirmationPage } from './pages/OrderConfirmationPage';
import { TrackOrderPage } from './pages/TrackOrderPage';
import { PolicyPage } from './pages/PolicyPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { AdminThemeScope } from './components/admin/ui/adminTheme';
import { ToastProvider } from './components/admin/ui/Toast';
import { AdminAccountPage } from './pages/AdminAccountPage';
import { AdminAlertSettingsPage } from './pages/AdminAlertSettingsPage';
import { AdminInventoryPage } from './pages/AdminInventoryPage';
import { AdminQuotesPage } from './pages/AdminQuotesPage';
import { AdminQuoteEditorPage } from './pages/AdminQuoteEditorPage';
import { AdminPaymentsPage } from './pages/AdminPaymentsPage';
import { AdminManualOrderPage } from './pages/AdminManualOrderPage';
import { AdminOrderPage } from './pages/AdminOrderPage';
import { AdminOrdersPage } from './pages/AdminOrdersPage';
import { AdminCustomersPage } from './pages/AdminCustomersPage';
import { AdminDealerPage } from './pages/AdminDealerPage';
import { AdminDealersPage } from './pages/AdminDealersPage';
import { AdminDealerTiersPage } from './pages/AdminDealerTiersPage';
import { QuotePage } from './pages/QuotePage';
import { AdminLeadsPage } from './pages/AdminLeadsPage';
import { AdminCouponsPage } from './pages/AdminCouponsPage';
import { AdminProductsPage } from './pages/AdminProductsPage';
import { AdminNewProductPage } from './pages/AdminNewProductPage';
import { AdminProductEditorPage } from './pages/AdminProductEditorPage';
import { AdminTeamPage } from './pages/AdminTeamPage';
import { AdminAuditPage } from './pages/AdminAuditPage';
import { AdminPrivacyPage } from './pages/AdminPrivacyPage';
import { AdminProfilePage } from './pages/AdminProfilePage';
import { AdminShopSettingsPage } from './pages/AdminShopSettingsPage';
import { AdminCustomerTypesPage } from './pages/AdminCustomerTypesPage';

import { CheckCircle2 } from 'lucide-react';
import { CatalogueProvider, storefrontRobots, useCatalogue } from './data/useCatalogue';
import { CatalogueBadge } from './components/CatalogueBadge';
import { captureAuthRedirect } from './lib/authRedirect';
import { applyLegacyRedirect, installLinkInterceptor, useLocation } from './lib/router';
import { matchRoute } from './routes';
import { track } from './lib/track';
import { useDocumentMeta } from './lib/useDocumentMeta';
import { rememberCoupon } from './lib/couponSession';
import { rememberUtm } from './lib/submitLead';

function AppContent() {
  const location = useLocation();
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const matched = matchRoute(location.pathname);
  const catalogue = useCatalogue();
  const adminHash = location.pathname === '/' ? location.hash.split('?')[0] : '';
  const isAdminView = adminHash === '#/admin' || adminHash === '#admin' || adminHash.startsWith('#/admin/') || adminHash.startsWith('#admin/');
  const isCheckoutView = location.pathname === '/checkout';
  const productMissing =
    matched.key === 'product' &&
    storefrontRobots(catalogue.source, catalogue.products, matched.params.slug) === 'noindex';
  const meta = isAdminView
    ? matched.meta
    : matched.key === 'notfound' || productMissing
      ? {
          ...matched.meta,
          noindex: true,
          ...(productMissing ? { title: 'Page not found | ColdEasy' } : {}),
        }
      : matched.meta;
  useDocumentMeta(meta);

  useEffect(() => {
    const onHash = () => {
      const raw = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : '';
      if (raw && !raw.startsWith('/') && (raw.includes('access_token=') || raw.startsWith('error'))) {
        captureAuthRedirect();
      }
      applyLegacyRedirect();
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => installLinkInterceptor(), []);

  useEffect(() => {
    if (isAdminView) return;
    rememberUtm();
    rememberCoupon();
    track('page_view', { page_path: location.pathname });
  }, [isAdminView, location.pathname, location.search, location.hash]);

  const previousPath = useRef(location.pathname);
  const firstPaint = useRef(true);
  useEffect(() => {
    if (firstPaint.current) {
      firstPaint.current = false;
      previousPath.current = location.pathname;
      return;
    }
    const section = new URLSearchParams(location.search).get('section');
    const about = (path: string) => path === '/about' || path.startsWith('/about/');
    const stay =
      (about(previousPath.current) && about(location.pathname)) || Boolean(section);
    previousPath.current = location.pathname;
    if (stay) return;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [location.pathname, location.search]);

  const showToast = (message: string) => {
    setToastMessage(message);
    setTimeout(() => {
      setToastMessage(null);
    }, 4000);
  };

  const renderCurrentView = () => {
    if (isAdminView) {
      const adminPath = location.hash.split('?')[0];
      if (adminPath === '#/admin/settings/alerts' || adminPath === '#admin/settings/alerts') {
        return <AdminAlertSettingsPage />;
      }
      if (adminPath === '#/admin/settings/shop' || adminPath === '#admin/settings/shop') {
        return <AdminShopSettingsPage />;
      }
      if (adminPath === '#/admin/coupons' || adminPath === '#admin/coupons' || adminPath.startsWith('#/admin/coupons/') || adminPath.startsWith('#admin/coupons/')) {
        return <AdminCouponsPage />;
      }
      if (adminPath === '#/admin/settings/dealer-tiers' || adminPath === '#admin/settings/dealer-tiers') {
        return <AdminDealerTiersPage />;
      }
      if (adminPath === '#/admin/settings/customer-types' || adminPath === '#admin/settings/customer-types') {
        return <AdminCustomerTypesPage />;
      }
      if (adminPath === '#/admin/products' || adminPath === '#admin/products') return <AdminProductsPage />;
      if (adminPath.startsWith('#/admin/products/') || adminPath.startsWith('#admin/products/')) {
        const productSlug = decodeURIComponent(adminPath.split('/').pop() ?? '');
        if (productSlug === 'new') return <AdminNewProductPage />;
        return <AdminProductEditorPage slug={productSlug} />;
      }
      if (adminPath === '#/admin/team' || adminPath === '#admin/team') return <AdminTeamPage />;
      if (adminPath === '#/admin/audit' || adminPath === '#admin/audit') return <AdminAuditPage />;
      if (adminPath === '#/admin/privacy' || adminPath === '#admin/privacy') return <AdminPrivacyPage />;
      if (adminPath === '#/admin/leads' || adminPath === '#admin/leads' || adminPath.startsWith('#/admin/leads/') || adminPath.startsWith('#admin/leads/')) {
        return <AdminLeadsPage />;
      }
      if (adminPath === '#/admin/inventory' || adminPath === '#admin/inventory') {
        return <AdminInventoryPage />;
      }
      if (adminPath === '#/admin/quotes' || adminPath === '#admin/quotes') return <AdminQuotesPage />;
      if (adminPath === '#/admin/quotes/new' || adminPath.startsWith('#/admin/quotes/')) {
        const no = adminPath.split('/').pop() ?? 'new';
        return <AdminQuoteEditorPage quoteNo={no} />;
      }
      if (adminPath === '#/admin/payments' || adminPath === '#admin/payments') return <AdminPaymentsPage />;
      if (adminPath === '#/admin/orders' || adminPath === '#admin/orders') return <AdminOrdersPage />;
      if (adminPath === '#/admin/orders/new') return <AdminManualOrderPage />;
      if (adminPath.startsWith('#/admin/orders/')) return <AdminOrderPage orderNo={decodeURIComponent(adminPath.split('/').pop() ?? '')} />;
      if (adminPath === '#/admin/dealers' || adminPath === '#admin/dealers') return <AdminDealersPage />;
      if (adminPath.startsWith('#/admin/dealers/') || adminPath.startsWith('#admin/dealers/')) {
        return <AdminDealerPage organisationId={decodeURIComponent(adminPath.split('/').pop() ?? '')} />;
      }
      if (adminPath === '#/admin/customers' || adminPath === '#admin/customers') return <AdminCustomersPage />;
      if (adminPath.startsWith('#/admin/customers/contact/')) return <AdminCustomersPage contactId={adminPath.split('/').pop()} />;
      if (adminPath.startsWith('#/admin/customers/org/')) return <AdminCustomersPage orgId={adminPath.split('/').pop()} />;
      if (adminPath === '#/admin/account' || adminPath === '#admin/account') {
        return <AdminProfilePage />;
      }
      return <AdminAccountPage />;
    }

    const searchParams = new URLSearchParams(location.search);
    const productQuery = searchParams.get('product') || undefined;
    const path = location.pathname.replace(/\/$/, '') || '/';

    if (path === '/') return <HomePage onShowToast={showToast} />;
    if (path === '/products') return <ProductsListPage onShowToast={showToast} />;
    if (matched.key === 'product') return <ProductPage slug={matched.params.slug} onShowToast={showToast} />;
    if (path === '/cart') return <CartPage />;
    if (path === '/checkout') return <CheckoutPage />;
    if (matched.key === 'order') return <OrderConfirmationPage orderId={matched.params.id} />;
    if (matched.key === 'quote') return <QuotePage token={matched.params.token} />;
    if (path === '/track') return <TrackOrderPage />;
    if (path === '/calculator') return <NotFoundPage />;
    if (path === '/science') return <SciencePage />;
    if (matched.key === 'deployment-story') return <DeploymentStoryPage slug={matched.params.slug} />;
    if (matched.key === 'customer-story') return <CustomerStoryDetailPage storyId={matched.params.id} />;
    if (path === '/impact') return <ImpactPage />;
    if (matched.key === 'about' || path === '/about') return <AboutPage />;
    if (path === '/contact') return <ContactPage />;
    if (path === '/partner/distributor') return <LeadFormPage formType="distributor" />;
    if (path === '/partner/partner') return <LeadFormPage formType="partner" />;
    if (path === '/partner/affiliate') return <LeadFormPage formType="affiliate" />;
    if (path === '/enquiry/bulk') return <LeadFormPage formType="bulk" initialProductSlug={productQuery} />;
    if (path === '/terms') return <PolicyPage type="terms" />;
    if (path === '/privacy') return <PolicyPage type="privacy" />;
    if (path === '/refund-policy') return <PolicyPage type="refund" />;
    if (path === '/shipping-policy') return <PolicyPage type="shipping" />;
    return <NotFoundPage />;
  };

  return (
    <div className="min-h-screen flex flex-col bg-cream text-ink font-body selection:bg-marigold-light selection:text-ink">
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-20 right-4 sm:right-8 z-50 bg-[#18140E] text-[#EDE8DE] px-5 py-3 rounded-full shadow-2xl border border-white/20 flex items-center gap-3 animate-in fade-in slide-in-from-top-3 duration-300 font-heading text-xs uppercase tracking-wider"
        >
          <CheckCircle2 className="w-4 h-4 text-leaf" />
          <span>{toastMessage}</span>
        </div>
      )}

      {!isCheckoutView && !isAdminView && (
        <>
          <TopBar onShowToast={showToast} />
          <Header pathname={location.pathname} />
        </>
      )}

      <main className="flex-1">
        {isAdminView ? (
          <AdminThemeScope>
            <ToastProvider>{renderCurrentView()}</ToastProvider>
          </AdminThemeScope>
        ) : (
          renderCurrentView()
        )}
      </main>

      {!isCheckoutView && !isAdminView && (
        <>
          <WaveDivider variant="layered" className="text-[#18140E]" />
          <Footer />
        </>
      )}

      {!isAdminView && <CartDrawer />}
      <TrackingDebugPanel />
      {!isAdminView && <WhatsAppFloatingButton />}
      {!isAdminView && <ThemeToggleFloatingButton />}
      {!isAdminView && <CatalogueBadge />}
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <CatalogueProvider>
          <CartProvider>
            <AppContent />
          </CartProvider>
        </CatalogueProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}
