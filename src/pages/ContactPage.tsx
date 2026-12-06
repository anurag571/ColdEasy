import React, { useRef, useState } from 'react';
import { SectionHeading } from '../components/SectionHeading';
import { INDIAN_STATES_AND_UTS } from '../data/mock';
import { ImagePlaceholder } from '../components/ImagePlaceholder';
import { track } from '../lib/track';
import { Mail, Phone, MessageCircle, MapPin, ExternalLink, CheckCircle2, Send, Loader2 } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { COMPANY } from '../content/company';
import { submitLead, useFormReady, type LeadReason } from '../lib/submitLead';
import { FormHoneypot } from '../components/FormHoneypot';
import { LeadFormError } from '../components/LeadFormError';
import { TurnstileWidget, turnstileRequired, type TurnstileHandle } from '../components/TurnstileWidget';
import { DATA_REQUEST_SUCCESS, DATA_REQUEST_TYPES } from '../components/DataRequestForm';

const contactTileClass =
  'group relative flex cursor-pointer flex-col justify-between overflow-hidden rounded-[24px] border border-ink/10 bg-white p-6 shadow-2xs lift-card';

export const ContactPage: React.FC = () => {
  const { t } = useLanguage();
  const [formData, setFormData] = useState({
    name: '',
    mobile: '',
    email: '',
    enquiryType: 'customer',
    requestType: 'access',
    userRole: 'Farmer',
    state: 'Maharashtra',
    pincode: '',
    message: '',
    consentFollowup: false,
    consentMarketing: false,
    website: '',
  });

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [refNo, setRefNo] = useState('');
  const [reason, setReason] = useState<LeadReason | null>(null);
  const [token, setToken] = useState('');
  const mountedAt = useRef(Date.now());
  const formReady = useFormReady();
  const turnstileRef = useRef<TurnstileHandle>(null);

  const validate = () => {
    const errs: Record<string, string> = {};
    if (!formData.name.trim()) {
      errs.name = t('contact.name_error');
    }
    const cleanMobile = formData.mobile.replace(/\D/g, '');
    if (!/^[6-9]\d{9}$/.test(cleanMobile)) {
      errs.mobile = t('contact.mobile_error');
    }
    if (formData.pincode && !/^\d{6}$/.test(formData.pincode.trim())) {
      errs.pincode = t('contact.pincode_error');
    }
    if (formData.enquiryType === 'privacy' && formData.message.length > 1000) {
      errs.message = 'Keep the details to 1000 characters.';
    }
    if (!formData.consentFollowup) {
      errs.consent = t('consent.followup');
    }
    return errs;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationErrors = validate();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setErrors({});
    setReason(null);
    setIsSending(true);
    const leadType =
      formData.enquiryType === 'bulk'
        ? 'bulk'
        : formData.enquiryType === 'partner'
          ? 'partner'
          : formData.enquiryType === 'privacy'
            ? 'privacy'
            : 'contact';
    const persona =
      formData.userRole === 'Farmer'
        ? 'farmer'
        : formData.userRole.startsWith('Vendor')
          ? 'vendor'
          : formData.userRole.startsWith('FPO')
            ? 'fpo'
            : formData.userRole === 'Business'
              ? 'business'
              : 'other';
    const needsOrganisation = leadType === 'bulk' || leadType === 'partner';
    const result = await submitLead('enquiry', {
      type: leadType,
      name: formData.name.trim(),
      mobile: formData.mobile,
      email: formData.email.trim() || undefined,
      persona,
      state: formData.state,
      pincode: formData.pincode.trim() || undefined,
      message: formData.message.trim() || undefined,
      organisation: needsOrganisation ? formData.name.trim() : undefined,
      consent_followup: true,
      consent_marketing: formData.consentMarketing,
      website: formData.website,
      turnstile_token: token,
      mountedAt: mountedAt.current,
      answers: {
        enquiry_type: formData.enquiryType,
        user_role: formData.userRole,
        ...(leadType === 'privacy' ? { request_type: formData.requestType } : {}),
        ...(needsOrganisation ? { organisation_from_name: true } : {}),
      },
    });
    setIsSending(false);
    if (result.ok === false) {
      setReason(result.reason);
      if (result.fields) setErrors(result.fields);
      turnstileRef.current?.reset();
      return;
    }
    track('generate_lead', { form_type: leadType, enquiry_type: formData.enquiryType });
    setRefNo(result.ref);
    setIsSubmitted(true);
  };

  return (
    <div className="page-wash w-full py-10 md:py-16">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
        <div className="mb-10">
          <SectionHeading
            title={t('contact.title')}
            subtitle={t('contact.subtitle')}
          />
        </div>

        {/* 1. Four Large Tappable Contact Tiles */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-14">
          {/* Tile 1: Email */}
          <a
            href="mailto:info@coldeasy.in"
            className={contactTileClass}
          >
            <span aria-hidden="true" className="marigold-bar absolute inset-x-0 top-0 h-[3px] bg-marigold" />
            <div>
              <div className="w-12 h-12 rounded-2xl bg-sky-light flex items-center justify-center mb-4 text-ink lift-icon">
                <Mail className="w-6 h-6 text-leaf" />
              </div>
              <span className="text-xs font-heading font-bold uppercase tracking-wider text-ink-60 block">
                {t('contact.email')}
              </span>
              <h3 className="font-heading font-bold text-base text-ink mt-1 truncate">
                info@coldeasy.in
              </h3>
            </div>
            <span className="mt-4 text-xs font-semibold text-leaf inline-flex items-center gap-1">
              {t('contact.send_email')}
            </span>
          </a>

          {/* Tile 2: Call */}
          <a
            href="tel:+919182968542"
            className={contactTileClass}
          >
            <span aria-hidden="true" className="marigold-bar absolute inset-x-0 top-0 h-[3px] bg-marigold" />
            <div>
              <div className="w-12 h-12 rounded-2xl bg-leaf-light flex items-center justify-center mb-4 text-leaf lift-icon">
                <Phone className="w-6 h-6 text-leaf" />
              </div>
              <span className="text-xs font-heading font-bold uppercase tracking-wider text-ink-60 block">
                {t('contact.call')}
              </span>
              <h3 className="font-heading font-bold text-base text-ink mt-1">+91 91829 68542</h3>
              <p className="text-[11px] text-ink-60 mt-1 font-body">{t('contact.hours')}</p>
            </div>
            <span className="mt-4 text-xs font-semibold text-leaf inline-flex items-center gap-1">
              {t('contact.call_now')}
            </span>
          </a>

          {/* Tile 3: WhatsApp */}
          <a
            href="https://api.whatsapp.com/send/?phone=919182968542&text&type=phone_number&app_absent=0"
            target="_blank"
            rel="noopener noreferrer"
            className={contactTileClass}
          >
            <span aria-hidden="true" className="marigold-bar absolute inset-x-0 top-0 h-[3px] bg-marigold" />
            <div>
              <div className="w-12 h-12 rounded-2xl bg-marigold-light flex items-center justify-center mb-4 text-ink lift-icon">
                <MessageCircle className="w-6 h-6 text-ink" />
              </div>
              <span className="text-xs font-heading font-bold uppercase tracking-wider text-ink-60 block">
                {t('contact.whatsapp')}
              </span>
              <h3 className="font-heading font-bold text-base text-ink mt-1 break-words">{t('contact.chat')}</h3>
              <p className="text-[11px] text-ink-60 mt-1 font-body">
                {t('contact.chat_hint')}
              </p>
            </div>
            <span className="mt-4 text-xs font-semibold text-leaf inline-flex items-center gap-1">
              {t('contact.open_whatsapp')}
            </span>
          </a>

          {/* Tile 4: Address */}
          <div className={contactTileClass}>
            <span aria-hidden="true" className="marigold-bar absolute inset-x-0 top-0 h-[3px] bg-marigold" />
            <div>
              <div className="w-12 h-12 rounded-2xl bg-sand flex items-center justify-center mb-4 text-ink lift-icon">
                <MapPin className="w-6 h-6 text-leaf" />
              </div>
              <span className="text-xs font-heading font-bold uppercase tracking-wider text-ink-60 block">
                {t('contact.office')}
              </span>
              <h3 className="font-heading font-bold text-xs text-ink mt-1 leading-snug">
                {t('contact.company')}
              </h3>
              <p className="text-[11px] text-ink-60 mt-1 break-words leading-relaxed">{COMPANY.office}</p>
            </div>

            <div className="mt-4 pt-3 border-t border-ink/5 flex items-center justify-between">
              <a
                href={COMPANY.mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-semibold text-leaf hover:underline inline-flex items-center gap-1"
              >
                {t('contact.open_maps')} <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </div>

        {/* Map Image Placeholder */}
        <div className="mb-14 rounded-[24px] bg-white p-4 border border-ink/10 shadow-xs overflow-hidden">
          <ImagePlaceholder
            label={t('contact.map_label')}
            sublabel={t('contact.map_sub')}
            aspectRatio="aspect-[21/9] sm:aspect-[32/9]"
            className="bg-sand/70"
          />
        </div>

        {/* 2. Contact Form */}
        <div className="max-w-2xl mx-auto bg-white rounded-[28px] p-6 sm:p-10 border border-ink/10 shadow-md">
          <h3 className="font-heading font-bold text-xl uppercase tracking-wider text-ink mb-2">
            {t('contact.form_title')}
          </h3>
          <p className="text-xs sm:text-sm text-ink-60 font-body mb-8">
            {t('contact.form_desc')}
          </p>

          {!isSubmitted ? (
            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Name */}
              <div>
                <label className="block text-xs font-heading font-bold uppercase tracking-wider text-ink mb-1.5">
                  {t('contact.name')}
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder={t('contact.name_placeholder')}
                  className="w-full px-4 py-3 rounded-full border border-ink-40/60 text-xs sm:text-sm font-medium focus:border-leaf focus:outline-hidden"
                />
                {errors.name && (
                  <p className="mt-1 text-xs text-chilli font-medium">{errors.name}</p>
                )}
              </div>

              {/* Mobile */}
              <div>
                <label className="block text-xs font-heading font-bold uppercase tracking-wider text-ink mb-1.5">
                  {t('contact.mobile')}
                </label>
                <div className="flex rounded-full border border-ink-40/60 overflow-hidden bg-white">
                  <span className="px-3.5 py-3 bg-sand text-ink-60 text-xs sm:text-sm font-semibold border-r border-ink-40/40 select-none flex items-center">
                    +91
                  </span>
                  <input
                    type="tel"
                    maxLength={10}
                    value={formData.mobile}
                    onChange={(e) => setFormData({ ...formData, mobile: e.target.value })}
                    placeholder="98765 43210"
                    className="flex-1 px-4 py-3 text-xs sm:text-sm text-ink outline-hidden font-medium"
                  />
                </div>
                {errors.mobile && (
                  <p className="mt-1 text-xs text-chilli font-medium">{errors.mobile}</p>
                )}
              </div>

              {/* Email (optional) */}
              <div>
                <label className="block text-xs font-heading font-bold uppercase tracking-wider text-ink mb-1.5">
                  {t('contact.email_field')}
                </label>
                <input
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  placeholder="name@example.com"
                  className="w-full px-4 py-3 rounded-full border border-ink-40/60 text-xs sm:text-sm font-medium focus:border-leaf focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-heading font-bold uppercase tracking-wider text-ink mb-1.5">
                  {t('contact.enquiry')}
                </label>
                <select
                  value={formData.enquiryType}
                  onChange={(e) => setFormData({ ...formData, enquiryType: e.target.value })}
                  className="min-h-[44px] w-full rounded-full border border-ink-40/60 bg-white px-4 py-3 text-xs font-medium focus:border-leaf focus:outline-hidden sm:text-sm"
                >
                  <option value="customer">{t('contact.enquiry.customer')}</option>
                  <option value="bulk">{t('contact.enquiry.bulk')}</option>
                  <option value="partner">{t('contact.enquiry.partner')}</option>
                  <option value="media">{t('contact.enquiry.media')}</option>
                  <option value="privacy">Data request</option>
                </select>
              </div>

              {formData.enquiryType === 'privacy' && (
                <div>
                  <label className="block text-xs font-heading font-bold uppercase tracking-wider text-ink mb-1.5">
                    Request type
                  </label>
                  <select
                    value={formData.requestType}
                    onChange={(e) => setFormData({ ...formData, requestType: e.target.value })}
                    className="min-h-[44px] w-full rounded-full border border-ink-40/60 bg-white px-4 py-3 text-xs font-medium focus:border-leaf focus:outline-hidden sm:text-sm"
                  >
                    {DATA_REQUEST_TYPES.map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </div>
              )}

              {/* I am a */}
              <div>
                <label className="block text-xs font-heading font-bold uppercase tracking-wider text-ink mb-1.5">
                  {t('contact.role')}
                </label>
                <select
                  value={formData.userRole}
                  onChange={(e) => setFormData({ ...formData, userRole: e.target.value })}
                  className="w-full px-4 py-3 rounded-full border border-ink-40/60 text-xs sm:text-sm font-medium focus:border-leaf focus:outline-hidden bg-white"
                >
                  <option value="Farmer">{t('contact.role.farmer')}</option>
                  <option value="Vendor or retailer">{t('contact.role.vendor')}</option>
                  <option value="FPO or cooperative">{t('contact.role.fpo')}</option>
                  <option value="Business">{t('contact.role.business')}</option>
                  <option value="Other">{t('contact.role.other')}</option>
                </select>
              </div>

              {/* State & Pincode */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-heading font-bold uppercase tracking-wider text-ink mb-1.5">
                    {t('contact.state')}
                  </label>
                  <select
                    value={formData.state}
                    onChange={(e) => setFormData({ ...formData, state: e.target.value })}
                    className="w-full px-4 py-3 rounded-full border border-ink-40/60 text-xs sm:text-sm font-medium focus:border-leaf focus:outline-hidden bg-white"
                  >
                    {INDIAN_STATES_AND_UTS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-heading font-bold uppercase tracking-wider text-ink mb-1.5">
                    {t('contact.pincode')}
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    value={formData.pincode}
                    onChange={(e) => setFormData({ ...formData, pincode: e.target.value })}
                    placeholder="e.g. 560001"
                    className="w-full px-4 py-3 rounded-full border border-ink-40/60 text-xs sm:text-sm font-medium focus:border-leaf focus:outline-hidden"
                  />
                  {errors.pincode && (
                    <p className="mt-1 text-xs text-chilli font-medium">{errors.pincode}</p>
                  )}
                </div>
              </div>

              {/* Message */}
              <div>
                <label className="block text-xs font-heading font-bold uppercase tracking-wider text-ink mb-1.5">
                  {t('contact.message')}
                </label>
                <textarea
                  rows={4}
                  maxLength={formData.enquiryType === 'privacy' ? 1000 : undefined}
                  value={formData.message}
                  onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                  placeholder={t('contact.message_placeholder')}
                  className="w-full p-4 rounded-2xl border border-ink-40/60 text-xs sm:text-sm font-medium focus:border-leaf focus:outline-hidden"
                />
              </div>

              <label className="flex items-start gap-2.5 cursor-pointer">
                <input type="checkbox" checked={formData.consentFollowup} onChange={(e) => setFormData({ ...formData, consentFollowup: e.target.checked })} className="mt-0.5 h-4 w-4 accent-leaf" />
                <span className="text-xs text-ink">{t('consent.followup')} <a href="/privacy" className="text-leaf underline">{t('consent.privacy_link')}</a></span>
              </label>
              {errors.consent && <p className="text-xs text-chilli">{errors.consent}</p>}
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input type="checkbox" checked={formData.consentMarketing} onChange={(e) => setFormData({ ...formData, consentMarketing: e.target.checked })} className="mt-0.5 h-4 w-4 accent-leaf" />
                <span className="text-xs text-ink">{t('consent.marketing')}</span>
              </label>
              <FormHoneypot value={formData.website} onChange={(website) => setFormData({ ...formData, website })} />
              <TurnstileWidget ref={turnstileRef} onToken={setToken} />
              {reason && <LeadFormError reason={reason} />}

              <button
                type="submit"
                disabled={isSending || !formReady || (turnstileRequired && !token)}
                className="w-full py-4 px-6 rounded-full bg-leaf text-white font-heading font-bold text-xs uppercase tracking-wider hover:bg-leaf/90 transition-all flex items-center justify-center gap-2 cursor-pointer shadow-sm disabled:opacity-70"
              >
                {isSending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="w-4 h-4" />}
                {t('contact.submit')}
              </button>
            </form>
          ) : (
            <div className="p-8 text-center bg-leaf-light/50 rounded-[24px] border border-leaf/20 space-y-4">
              <div className="w-14 h-14 rounded-full bg-leaf text-white flex items-center justify-center mx-auto shadow-sm">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h4 className="font-heading font-bold text-xl uppercase tracking-wider text-ink">
                {t('contact.thanks')}
              </h4>
              <p className="text-sm text-ink-60 font-body max-w-md mx-auto">
                {formData.enquiryType === 'privacy'
                  ? DATA_REQUEST_SUCCESS
                  : <>{t('contact.thanks_desc')} {t('form.success.ref', { ref: refNo })}</>}
              </p>
              <button
                onClick={() => {
                  setIsSubmitted(false);
                  setFormData({
                    name: '',
                    mobile: '',
                    email: '',
                    enquiryType: 'customer',
                    requestType: 'access',
                    userRole: 'Farmer',
                    state: 'Maharashtra',
                    pincode: '',
                    message: '',
                    consentFollowup: false,
                    consentMarketing: false,
                    website: '',
                  });
                }}
                className="py-2.5 px-6 rounded-full bg-sand text-ink text-xs font-heading font-semibold uppercase tracking-wider hover:bg-sand/80"
              >
                {t('contact.another')}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
