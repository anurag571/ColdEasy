import { useEffect, useMemo, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage } from '../components/admin/AdminBits';
import { FieldHint } from '../components/admin/ui/FieldHint';
import { InfoTip } from '../components/admin/ui/InfoTip';
import { useAdminToast } from '../components/admin/ui/Toast';
import { Field } from '../components/admin/ui/primitives';
import { ProductPhotosTab, type ProductPhoto } from '../components/admin/ProductPhotosTab';
import { useRememberAdminReturn } from '../lib/adminReturn';
import { highlightError, moveSpec, specSavePayload, type SpecDraft } from '../lib/adminDesk';
import { formatInrFromPaise } from '../lib/format';
import { GST_RATE_OPTIONS, hsnProblem, publishGaps } from '../lib/productDraft';
import { plainStaffError } from '../content/adminErrors';
import { guardMessage, seoCounter, shouldBlockLeave } from '../lib/staffCopy';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';

type Tab = 'details' | 'variants' | 'photos' | 'specs' | 'highlights' | 'faqs' | 'history';

type Variant = {
  id: string;
  sku: string;
  variant_label: string | null;
  mrp_paise: number | null;
  price_paise: number | null;
  gst_rate_bps: number | null;
  hsn_code: string | null;
  price_floor_paise: number | null;
  emi_eligible: boolean;
  weight_g: number | null;
  length_mm: number | null;
  width_mm: number | null;
  height_mm: number | null;
  stock_qty: number;
  status: string;
  is_default: boolean;
  archived_at: string | null;
};

type Product = {
  id: string;
  slug: string;
  slug_locked_at: string | null;
  name: string;
  range_group: string;
  short_description: string | null;
  best_for: string[];
  not_for: string[];
  is_published: boolean;
  archived_at: string | null;
  seo_title: string | null;
  seo_description: string | null;
  spec_sheet_path: string | null;
  product_variants: Variant[] | null;
};

export function AdminProductEditorPage({ slug }: { slug: string }) {
  const session = useAdminSession();
  useRememberAdminReturn(session.status);
  const owner =
    session.status === 'ready' && (session.role === 'owner' || session.role === 'developer');
  const [tab, setTab] = useState<Tab>('details');
  const [product, setProduct] = useState<Product | null>(null);
  const [saved, setSaved] = useState('');
  const [error, setError] = useState('');
  const toast = useAdminToast();
  useEffect(() => {
    if (error) toast(error, 'error');
  }, [error, toast]);
  useEffect(() => {
    if (saved) toast(saved);
  }, [saved, toast]);
  const [dirty, setDirty] = useState(false);
  const [specs, setSpecs] = useState<SpecDraft[]>([]);
  const [highlights, setHighlights] = useState<Array<{ text: string; claim_id: string }>>([]);
  const [faqs, setFaqs] = useState<Array<{ question: string; answer: string }>>([]);
  const [history, setHistory] = useState<
    Array<{
      at: string;
      table_name?: string;
      actor_name: string | null;
      action: string;
      changed_columns: string[];
    }>
  >([]);
  const [rebuild, setRebuild] = useState<string | null>(null);
  const [photos, setPhotos] = useState<ProductPhoto[]>([]);
  const [soldVariantIds, setSoldVariantIds] = useState<string[]>([]);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (!supabase || session.status !== 'ready') return;
    supabase
      .from('products')
      .select(
        'id, slug, slug_locked_at, name, range_group, short_description, best_for, not_for, is_published, archived_at, seo_title, seo_description, spec_sheet_path, product_variants(id, sku, variant_label, mrp_paise, price_paise, gst_rate_bps, hsn_code, price_floor_paise, emi_eligible, weight_g, length_mm, width_mm, height_mm, stock_qty, status, is_default, archived_at)',
      )
      .eq('slug', slug)
      .maybeSingle()
      .then(({ data, error: queryError }) => {
        if (queryError || !data) {
          setError(queryError ? plainStaffError(guardMessage(queryError.message)) : 'Product not found.');
          return;
        }
        setProduct(data as Product);
        if (!supabase) return;
        const productId = (data as Product).id;
        supabase
          .from('product_specs')
          .select('section, label, value, sort_order')
          .eq('product_id', productId)
          .is('variant_id', null)
          .order('sort_order')
          .then(({ data: specRows }) => {
            setSpecs(
              (specRows ?? []).map((row) => ({
                section: row.section,
                label: row.label,
                value: row.value,
              })),
            );
          });
        supabase
          .from('product_highlights')
          .select('text, claim_id, sort_order')
          .eq('product_id', productId)
          .is('variant_id', null)
          .order('sort_order')
          .then(({ data: highlightRows }) => {
            setHighlights(
              (highlightRows ?? []).map((row) => ({
                text: row.text,
                claim_id: row.claim_id ?? '',
              })),
            );
          });
        supabase
          .from('faqs')
          .select('question, answer, sort_order')
          .eq('product_id', productId)
          .order('sort_order')
          .then(({ data: faqRows }) => {
            setFaqs((faqRows ?? []).map((row) => ({ question: row.question, answer: row.answer })));
          });
        supabase
          .from('product_media')
          .select('id, role, storage_path, thumb_path, alt, width, height, sort_order, variant_id')
          .eq('product_id', productId)
          .order('sort_order')
          .then(({ data: mediaRows }) => {
            setPhotos((mediaRows ?? []) as ProductPhoto[]);
          });
        const variantIds = ((data as Product).product_variants ?? []).map((variant) => variant.id);
        if (variantIds.length) {
          supabase
            .from('order_items')
            .select('variant_id')
            .in('variant_id', variantIds)
            .then(({ data: sold }) => {
              setSoldVariantIds(
                Array.from(
                  new Set(
                    (sold ?? [])
                      .map((row) => row.variant_id)
                      .filter((id): id is string => Boolean(id)),
                  ),
                ),
              );
            });
        }
      });
    supabase
      .from('site_rebuilds')
      .select('triggered_at')
      .eq('status', 'triggered')
      .order('triggered_at', { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => setRebuild(data?.triggered_at ?? null));
  }, [session.status, slug, reloadToken]);

  useEffect(() => {
    const onLeave = (event: BeforeUnloadEvent) => {
      if (!shouldBlockLeave(dirty)) return;
      event.preventDefault();
    };
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, [dirty]);

  const titleCount = seoCounter(product?.seo_title ?? '', 60);
  const descriptionCount = seoCounter(product?.seo_description ?? '', 155);
  const previewTitle = product?.seo_title || product?.name || '';
  const previewBody = product?.seo_description || product?.short_description || '';

  const missingTax = useMemo(
    () =>
      (product?.product_variants ?? []).filter(
        (variant) => !variant.archived_at && (variant.gst_rate_bps == null || !variant.hsn_code),
      ),
    [product],
  );
  const gaps = useMemo(
    () =>
      publishGaps({
        shortDescription: product?.short_description ?? '',
        photos: photos.map((photo) => ({
          role: photo.role,
          alt: photo.alt,
          variantId: photo.variant_id,
        })),
        variants: (product?.product_variants ?? []).map((variant) => ({
          sku: variant.sku,
          status: variant.status,
          pricePaise: variant.price_paise,
          mrpPaise: variant.mrp_paise,
          gstRateBps: variant.gst_rate_bps,
          hsnCode: variant.hsn_code,
          archived: Boolean(variant.archived_at),
        })),
      }),
    [photos, product],
  );
  const readyToPublish = gaps.every((item) => item.ok);

  function patch(next: Partial<Product>) {
    setProduct((current) => (current ? { ...current, ...next } : current));
    setDirty(true);
    setSaved('');
  }

  async function save() {
    if (!supabase || !product) return;
    setError('');
    if (tab === 'specs') {
      const role = session.status === 'ready' ? session.role : '';
      if (role === 'owner' || role === 'operations' || role === 'developer') {
        const { error: rpcError } = await supabase.rpc('admin_save_product_specs', {
          p_product_id: product.id,
          p_specs: specSavePayload(specs),
        });
        if (rpcError) {
          setError(plainStaffError(guardMessage(rpcError.message)));
          return;
        }
      } else {
        const { error: deleteError } = await supabase
          .from('product_specs')
          .delete()
          .eq('product_id', product.id)
          .is('variant_id', null);
        if (deleteError) {
          setError(plainStaffError(guardMessage(deleteError.message)));
          return;
        }
        if (specs.length > 0) {
          const { error: insertError } = await supabase
            .from('product_specs')
            .insert(specSavePayload(specs).map((row) => ({ ...row, product_id: product.id })));
          if (insertError) {
            setError(plainStaffError(guardMessage(insertError.message)));
            return;
          }
        }
      }
    } else if (tab === 'highlights') {
      const blocked = highlights.map((row) => highlightError(row.text)).find(Boolean);
      if (blocked) {
        setError(blocked);
        return;
      }
      const { error: deleteError } = await supabase
        .from('product_highlights')
        .delete()
        .eq('product_id', product.id)
        .is('variant_id', null);
      if (deleteError) {
        setError(plainStaffError(guardMessage(deleteError.message)));
        return;
      }
      if (highlights.length > 0) {
        const { error: insertError } = await supabase
          .from('product_highlights')
          .insert(
            highlights.map((row, index) => ({
              product_id: product.id,
              text: row.text.trim(),
              claim_id: row.claim_id.trim() || null,
              sort_order: index * 10,
            })),
          );
        if (insertError) {
          setError(plainStaffError(guardMessage(insertError.message)));
          return;
        }
      }
    } else if (tab === 'faqs') {
      const { error: deleteError } = await supabase
        .from('faqs')
        .delete()
        .eq('product_id', product.id);
      if (deleteError) {
        setError(plainStaffError(guardMessage(deleteError.message)));
        return;
      }
      if (faqs.length > 0) {
        const { error: insertError } = await supabase.from('faqs').insert(
          faqs.map((row, index) => ({
            product_id: product.id,
            question: row.question.trim(),
            answer: row.answer.trim(),
            is_published: true,
            sort_order: index * 10,
          })),
        );
        if (insertError) {
          setError(plainStaffError(guardMessage(insertError.message)));
          return;
        }
      }
    } else {
      const { error: updateError } = await supabase
        .from('products')
        .update({
          name: product.name,
          ...(product.slug_locked_at ? {} : { slug: product.slug }),
          short_description: product.short_description,
          best_for: product.best_for,
          not_for: product.not_for,
          seo_title: product.seo_title,
          seo_description: product.seo_description,
          spec_sheet_path: product.spec_sheet_path,
        })
        .eq('id', product.id);
      if (updateError) {
        setError(plainStaffError(guardMessage(updateError.message)));
        return;
      }
    }
    setDirty(false);
    setSaved('Live on the site now. Search listing updates in about 10 minutes.');
  }

  async function setFlag(patchRow: { is_published?: boolean; archived_at?: string | null }) {
    if (!supabase || !product) return;
    const { error: updateError } = await supabase
      .from('products')
      .update(patchRow)
      .eq('id', product.id);
    if (updateError) {
      setError(plainStaffError(guardMessage(updateError.message)));
      return;
    }
    setProduct({
      ...product,
      ...patchRow,
      is_published: patchRow.archived_at ? false : (patchRow.is_published ?? product.is_published),
    });
  }

  async function loadHistory() {
    if (!supabase || !product) return;
    const tables = ['products', 'product_specs', 'product_highlights', 'faqs'] as const;
    const collected: typeof history = [];
    for (const table of tables) {
      const { data, error: rpcError } = await supabase.rpc('admin_audit_search', {
        p_table: table,
        p_actor: null,
        p_from: null,
        p_to: null,
        p_row_id: null,
        p_limit: 20,
        p_offset: 0,
      });
      if (rpcError) {
        setError(plainStaffError(guardMessage(rpcError.message)));
        return;
      }
      collected.push(
        ...((data ?? []) as typeof history).map((row) => ({ ...row, table_name: table })),
      );
    }
    setHistory(collected);
    setTab('history');
  }

  if (!product) {
    return (
      <AdminLayout>
        <AdminPage title="Product">{error || 'Loading…'}</AdminPage>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout>
      <AdminPage
        title={product.name}
        pageKey="products"
        help={product.archived_at ? 'Archived' : product.is_published ? 'Published' : 'Hidden'}
      >
        {!product.is_published && !product.archived_at && (
          <div className="mb-4 rounded-2xl border border-ink/10 p-3 text-sm">
            <div className="mb-1 flex items-center gap-1">
              <span className="font-semibold">Publish checklist</span>
              <InfoTip helpKey="products.publish" />
            </div>
            <FieldHint helpKey="products.publish" />
            <ul className="mt-2 space-y-1">
              {gaps.map((item) => (
                <li key={item.id}>
                  {item.ok ? 'Done' : 'Needed'} · {item.label}
                  {!item.ok && (
                    <button
                      type="button"
                      className="ml-2 text-leaf underline"
                      onClick={() => setTab(item.tab)}
                    >
                      Fix
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="mb-4 flex min-w-0 flex-wrap gap-2">
          {(
            ['details', 'variants', 'photos', 'specs', 'highlights', 'faqs', 'history'] as Tab[]
          ).map((item) => (
            <button
              key={item}
              type="button"
              data-tab={item}
              className={`rounded-full px-3 py-1 text-sm ${tab === item ? 'bg-ink text-cream' : 'border border-ink/15'}`}
              onClick={() => (item === 'history' ? loadHistory() : setTab(item))}
            >
              {
                {
                  details: 'Details',
                  variants: 'Variants',
                  photos: 'Photos',
                  specs: 'Specs',
                  highlights: 'Highlights',
                  faqs: 'FAQs',
                  history: 'History',
                }[item]
              }
            </button>
          ))}
        </div>
        {tab === 'details' && (
          <div className="space-y-3">
            <label className="block text-sm">
              Name
              <input
                className="mt-1 w-full rounded-xl border px-3 py-2"
                value={product.name}
                onChange={(event) => patch({ name: event.target.value })}
              />
            </label>
            <label className="block text-sm">
              Slug
              <input
                className="mt-1 w-full rounded-xl border px-3 py-2"
                value={product.slug}
                readOnly={Boolean(product.slug_locked_at)}
                onChange={(event) => patch({ slug: event.target.value })}
              />
            </label>
            <p className="text-sm text-ink-60">coldeasy.in/products/{product.slug}</p>
            {!product.slug_locked_at && (
              <p className="text-sm text-chilli">This link can't change after publishing.</p>
            )}
            <label className="block text-sm">
              Short description
              <textarea
                className="mt-1 w-full rounded-xl border px-3 py-2"
                value={product.short_description ?? ''}
                onChange={(event) => patch({ short_description: event.target.value })}
              />
            </label>
            <label className="block text-sm">
              SEO title ({titleCount.used}/{titleCount.limit})
              <input
                className="mt-1 w-full rounded-xl border px-3 py-2"
                value={product.seo_title ?? ''}
                onChange={(event) => patch({ seo_title: event.target.value })}
              />
            </label>
            <label className="block text-sm">
              SEO description ({descriptionCount.used}/{descriptionCount.limit})
              <textarea
                className="mt-1 w-full rounded-xl border px-3 py-2"
                value={product.seo_description ?? ''}
                onChange={(event) => patch({ seo_description: event.target.value })}
              />
            </label>
            <div className="rounded-2xl border border-ink/10 p-3 text-sm">
              <p className="text-leaf">{previewTitle || 'Title'}</p>
              <p className="text-ink-60">{previewBody || 'Description'}</p>
            </div>
            <label className="block text-sm">
              Spec sheet path
              <input
                className="mt-1 w-full rounded-xl border px-3 py-2"
                value={product.spec_sheet_path ?? ''}
                onChange={(event) => patch({ spec_sheet_path: event.target.value })}
              />
            </label>
          </div>
        )}
        {tab === 'variants' && (
          <ul className="space-y-3">
            {(product.product_variants ?? []).map((variant) => (
              <li key={variant.id} className="rounded-2xl border border-ink/10 p-3 text-sm">
                <p className="font-semibold">
                  {variant.sku} {variant.variant_label ?? ''}
                </p>
                <Field label="Selling price (Rs)" helpKey="products.price">
                  <input
                    key={`${variant.id}-${variant.price_paise ?? ''}`}
                    className="w-full rounded-xl border px-3 py-2"
                    inputMode="decimal"
                    defaultValue={
                      variant.price_paise == null ? '' : String(variant.price_paise / 100)
                    }
                    onBlur={async (event) => {
                      if (!supabase) return;
                      const rupees = Number(event.target.value);
                      if (!Number.isFinite(rupees)) return;
                      const next = Math.round(rupees * 100);
                      if (next === variant.price_paise) return;
                      const { error: priceError } = await supabase
                        .from('product_variants')
                        .update({ price_paise: next })
                        .eq('id', variant.id);
                      setError(priceError ? plainStaffError(guardMessage(priceError.message)) : '');
                      if (!priceError)
                        setSaved(
                          'Live on the site now. Search listing updates in about 10 minutes.',
                        );
                    }}
                  />
                </Field>
                <p className="mt-2 flex flex-wrap items-center gap-1">
                  MRP {variant.mrp_paise == null ? '—' : formatInrFromPaise(variant.mrp_paise)}
                  {' · '}
                  floor{' '}
                  {variant.price_floor_paise == null
                    ? '—'
                    : formatInrFromPaise(variant.price_floor_paise)}
                  {' · operations can move the price by at most 10%.'}
                  <InfoTip helpKey="products.floor" />
                </p>
                <p>
                  GST {variant.gst_rate_bps ?? 'missing'} · HSN {variant.hsn_code ?? 'missing'} ·
                  stock {variant.stock_qty}
                </p>
                {(variant.gst_rate_bps == null || !variant.hsn_code) && (
                  <p className="text-chilli">Can't be sold online: GST rate / HSN missing</p>
                )}
                {owner ? (
                  <VariantTaxFields
                    variant={variant}
                    skuLocked={soldVariantIds.includes(variant.id)}
                    onSaved={(next) => {
                      setProduct((current) =>
                        current
                          ? {
                              ...current,
                              product_variants: (current.product_variants ?? []).map((item) =>
                                item.id === variant.id ? { ...item, ...next } : item,
                              ),
                            }
                          : current,
                      );
                      setSaved('Saved. A published product asks for a site rebuild.');
                    }}
                    onError={setError}
                  />
                ) : (
                  <p className="text-ink-60">
                    GST, HSN, MRP, SKU and the price floor are locked. Ask the owner.
                  </p>
                )}
                <a className="text-leaf underline" href={`/#/admin/inventory`}>
                  Adjust stock
                </a>
              </li>
            ))}
            {missingTax.length > 0 && (
              <p className="text-sm text-chilli">
                {missingTax.length} variant{missingTax.length === 1 ? '' : 's'} cannot be sold
                online.
              </p>
            )}
          </ul>
        )}
        {tab === 'variants' && owner && product && (
          <AddVariantForm
            productId={product.id}
            onAdded={() => setReloadToken((value) => value + 1)}
            onError={setError}
          />
        )}
        {tab === 'photos' && (
          <ProductPhotosTab
            productId={product.id}
            photos={photos}
            variants={(product.product_variants ?? []).map((variant) => ({
              id: variant.id,
              sku: variant.sku,
              variant_label: variant.variant_label,
            }))}
            canWrite={
              session.status === 'ready' &&
              ['owner', 'operations', 'marketing', 'developer'].includes(session.role)
            }
            onChanged={() => setReloadToken((value) => value + 1)}
          />
        )}
        {tab === 'specs' && (
          <div className="space-y-3">
            {['measurements', 'features_specs', 'materials_care'].map((section) => (
              <section key={section}>
                <h3 className="text-xs font-bold uppercase">{section.replaceAll('_', ' ')}</h3>
                {specs.map(
                  (row, index) =>
                    row.section === section && (
                      <div
                        key={`${section}-${index}`}
                        className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto]"
                      >
                        <input
                          aria-label={`${section} label ${index}`}
                          className="rounded-xl border px-3 py-2 text-sm"
                          value={row.label}
                          onChange={(event) => {
                            setSpecs((current) =>
                              current.map((item, itemIndex) =>
                                itemIndex === index ? { ...item, label: event.target.value } : item,
                              ),
                            );
                            setDirty(true);
                          }}
                        />
                        <input
                          aria-label={`${section} value ${index}`}
                          className="rounded-xl border px-3 py-2 text-sm"
                          value={row.value}
                          onChange={(event) => {
                            setSpecs((current) =>
                              current.map((item, itemIndex) =>
                                itemIndex === index ? { ...item, value: event.target.value } : item,
                              ),
                            );
                            setDirty(true);
                          }}
                        />
                        <span className="flex gap-1">
                          <button
                            type="button"
                            className="rounded-full border px-2 text-xs"
                            onClick={() => {
                              setSpecs((current) => moveSpec(current, index, -1));
                              setDirty(true);
                            }}
                          >
                            Up
                          </button>
                          <button
                            type="button"
                            className="rounded-full border px-2 text-xs"
                            onClick={() => {
                              setSpecs((current) => moveSpec(current, index, 1));
                              setDirty(true);
                            }}
                          >
                            Down
                          </button>
                          <button
                            type="button"
                            className="rounded-full border px-2 text-xs"
                            onClick={() => {
                              setSpecs((current) =>
                                current.filter((_, itemIndex) => itemIndex !== index),
                              );
                              setDirty(true);
                            }}
                          >
                            Delete
                          </button>
                        </span>
                      </div>
                    ),
                )}
                <button
                  type="button"
                  className="mt-2 text-sm text-leaf underline"
                  onClick={() => {
                    setSpecs((current) => [...current, { section, label: '', value: '' }]);
                    setDirty(true);
                  }}
                >
                  Add row
                </button>
              </section>
            ))}
          </div>
        )}
        {tab === 'highlights' && (
          <div className="space-y-2">
            {highlights.map((row, index) => (
              <div key={index} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                <input
                  aria-label={`Highlight ${index}`}
                  className="rounded-xl border px-3 py-2 text-sm"
                  value={row.text}
                  onChange={(event) => {
                    setHighlights((current) =>
                      current.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, text: event.target.value } : item,
                      ),
                    );
                    setDirty(true);
                    setError(highlightError(event.target.value) ?? '');
                  }}
                />
                <input
                  aria-label={`Claim ${index}`}
                  className="rounded-xl border px-3 py-2 text-sm"
                  placeholder="Claim id"
                  value={row.claim_id}
                  onChange={(event) => {
                    setHighlights((current) =>
                      current.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, claim_id: event.target.value } : item,
                      ),
                    );
                    setDirty(true);
                  }}
                />
                <span className="flex gap-1">
                  <button
                    type="button"
                    className="rounded-full border px-2 text-xs"
                    onClick={() => {
                      setHighlights((current) => moveSpec(current, index, -1));
                      setDirty(true);
                    }}
                  >
                    Up
                  </button>
                  <button
                    type="button"
                    className="rounded-full border px-2 text-xs"
                    onClick={() => {
                      setHighlights((current) => moveSpec(current, index, 1));
                      setDirty(true);
                    }}
                  >
                    Down
                  </button>
                  <button
                    type="button"
                    className="rounded-full border px-2 text-xs"
                    onClick={() => {
                      setHighlights((current) =>
                        current.filter((_, itemIndex) => itemIndex !== index),
                      );
                      setDirty(true);
                    }}
                  >
                    Delete
                  </button>
                </span>
              </div>
            ))}
            <button
              type="button"
              className="text-sm text-leaf underline"
              onClick={() => {
                setHighlights((current) => [...current, { text: '', claim_id: '' }]);
                setDirty(true);
              }}
            >
              Add highlight
            </button>
          </div>
        )}
        {tab === 'faqs' && (
          <div className="space-y-2">
            {faqs.map((row, index) => (
              <div key={index} className="grid gap-2">
                <input
                  aria-label={`Question ${index}`}
                  className="rounded-xl border px-3 py-2 text-sm"
                  value={row.question}
                  onChange={(event) => {
                    setFaqs((current) =>
                      current.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, question: event.target.value } : item,
                      ),
                    );
                    setDirty(true);
                  }}
                />
                <textarea
                  aria-label={`Answer ${index}`}
                  className="rounded-xl border px-3 py-2 text-sm"
                  value={row.answer}
                  onChange={(event) => {
                    setFaqs((current) =>
                      current.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, answer: event.target.value } : item,
                      ),
                    );
                    setDirty(true);
                  }}
                />
                <span className="flex gap-1">
                  <button
                    type="button"
                    className="rounded-full border px-2 text-xs"
                    onClick={() => {
                      setFaqs((current) => moveSpec(current, index, -1));
                      setDirty(true);
                    }}
                  >
                    Up
                  </button>
                  <button
                    type="button"
                    className="rounded-full border px-2 text-xs"
                    onClick={() => {
                      setFaqs((current) => moveSpec(current, index, 1));
                      setDirty(true);
                    }}
                  >
                    Down
                  </button>
                  <button
                    type="button"
                    className="rounded-full border px-2 text-xs"
                    onClick={() => {
                      setFaqs((current) => current.filter((_, itemIndex) => itemIndex !== index));
                      setDirty(true);
                    }}
                  >
                    Delete
                  </button>
                </span>
              </div>
            ))}
            <button
              type="button"
              className="text-sm text-leaf underline"
              onClick={() => {
                setFaqs((current) => [...current, { question: '', answer: '' }]);
                setDirty(true);
              }}
            >
              Add FAQ
            </button>
          </div>
        )}
        {tab === 'history' && (
          <ul className="space-y-2 text-sm">
            {history.map((row) => (
              <li key={`${row.table_name}-${row.at}-${row.action}`}>
                {row.at} · {row.table_name} · {row.actor_name ?? 'Someone'} · {row.action} ·{' '}
                {row.changed_columns.join(', ')}
              </li>
            ))}
            {history.length === 0 && <li>No history yet.</li>}
          </ul>
        )}
        {rebuild && <p className="mt-1 text-xs text-ink-60">Last site rebuild {rebuild}</p>}
        <div className="sticky bottom-16 mt-4 flex flex-wrap gap-2 bg-sand py-2">
          <button
            type="button"
            className="rounded-full bg-leaf px-4 py-2 text-sm font-semibold text-white"
            onClick={save}
          >
            Save
          </button>
          <button
            type="button"
            className="rounded-full border px-4 py-2 text-sm"
            onClick={() => window.location.reload()}
          >
            Discard
          </button>
          {owner && !product.is_published && !product.archived_at && (
            <button
              type="button"
              className="rounded-full border px-4 py-2 text-sm disabled:opacity-40"
              disabled={!readyToPublish}
              onClick={() => setFlag({ is_published: true })}
            >
              Publish
            </button>
          )}
          {owner && product.is_published && (
            <button
              type="button"
              className="rounded-full border px-4 py-2 text-sm"
              onClick={() => setFlag({ is_published: false })}
            >
              Hide
            </button>
          )}
          {owner && !product.archived_at && (
            <button
              type="button"
              className="rounded-full border px-4 py-2 text-sm"
              onClick={() =>
                setFlag({ archived_at: new Date().toISOString(), is_published: false })
              }
            >
              Archive
            </button>
          )}
          {owner && product.archived_at && (
            <button
              type="button"
              className="rounded-full border px-4 py-2 text-sm"
              onClick={() => setFlag({ archived_at: null })}
            >
              Restore
            </button>
          )}
        </div>
      </AdminPage>
    </AdminLayout>
  );
}

function VariantTaxFields({
  variant,
  skuLocked,
  onSaved,
  onError,
}: {
  variant: Variant;
  skuLocked: boolean;
  onSaved: (next: Partial<Variant>) => void;
  onError: (message: string) => void;
}) {
  const [sku, setSku] = useState(variant.sku);
  const [mrp, setMrp] = useState(variant.mrp_paise == null ? '' : String(variant.mrp_paise / 100));
  const [gst, setGst] = useState(variant.gst_rate_bps == null ? '' : String(variant.gst_rate_bps));
  const [hsn, setHsn] = useState(variant.hsn_code ?? '');
  const [weight, setWeight] = useState(variant.weight_g == null ? '' : String(variant.weight_g));

  async function save() {
    if (!supabase) return;
    if (hsn.trim() && hsnProblem(hsn)) {
      onError(hsnProblem(hsn) ?? '');
      return;
    }
    const mrpPaise = mrp.trim() ? Math.round(Number(mrp) * 100) : null;
    const { error } = await supabase
      .from('product_variants')
      .update({
        sku: skuLocked ? variant.sku : sku.trim().toUpperCase(),
        mrp_paise: mrpPaise,
        gst_rate_bps: gst ? Number(gst) : null,
        hsn_code: hsn.trim() || null,
        weight_g: weight.trim() ? Number(weight) : null,
      })
      .eq('id', variant.id);
    if (error) {
      onError(plainStaffError(guardMessage(error.message)));
      return;
    }
    onError('');
    onSaved({
      sku: skuLocked ? variant.sku : sku.trim().toUpperCase(),
      mrp_paise: mrpPaise,
      gst_rate_bps: gst ? Number(gst) : null,
      hsn_code: hsn.trim() || null,
      weight_g: weight.trim() ? Number(weight) : null,
    });
  }

  return (
    <div className="mt-2 grid gap-2">
      <Field label="SKU" helpKey="products.sku">
        <input
          className="w-full rounded-xl border px-3 py-2"
          value={sku}
          disabled={skuLocked}
          onChange={(event) => setSku(event.target.value)}
        />
      </Field>
      <Field label="MRP (Rs)" helpKey="products.mrp">
        <input
          className="w-full rounded-xl border px-3 py-2"
          inputMode="decimal"
          value={mrp}
          onChange={(event) => setMrp(event.target.value)}
        />
      </Field>
      <Field label="GST" helpKey="products.gst">
        <select
          className="w-full rounded-xl border px-3 py-2"
          value={gst}
          onChange={(event) => setGst(event.target.value)}
        >
          <option value="">Missing</option>
          {GST_RATE_OPTIONS.map((option) => (
            <option key={option.bps} value={option.bps}>
              {option.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="HSN" helpKey="products.hsn">
        <input
          className="w-full rounded-xl border px-3 py-2"
          value={hsn}
          onChange={(event) => setHsn(event.target.value)}
        />
      </Field>
      <label>
        Weight in grams
        <input
          className="mt-1 w-full rounded-xl border px-3 py-2"
          inputMode="numeric"
          value={weight}
          onChange={(event) => setWeight(event.target.value)}
        />
      </label>
      <button
        type="button"
        className="w-fit rounded-full border px-3 py-1 text-sm"
        onClick={() => void save()}
      >
        Save tax and SKU
      </button>
    </div>
  );
}

function AddVariantForm({
  productId,
  onAdded,
  onError,
}: {
  productId: string;
  onAdded: () => void;
  onError: (message: string) => void;
}) {
  const [label, setLabel] = useState('');
  const [sku, setSku] = useState('');
  const [status, setStatus] = useState('coming_soon');
  const [mrp, setMrp] = useState('');
  const [price, setPrice] = useState('');
  const [gst, setGst] = useState('');
  const [hsn, setHsn] = useState('');
  const [weight, setWeight] = useState('');

  async function add() {
    if (!supabase) return;
    const rupees = (value: string) => (value.trim() ? Math.round(Number(value) * 100) : undefined);
    const { error } = await supabase.rpc('admin_add_variant', {
      p: {
        product_id: productId,
        label,
        sku,
        status,
        mrp_paise: rupees(mrp),
        price_paise: rupees(price),
        gst_rate_bps: gst ? Number(gst) : undefined,
        hsn_code: hsn.trim() || undefined,
        weight_g: weight.trim() ? Number(weight) : undefined,
      },
    });
    if (error) {
      onError(plainStaffError(guardMessage(error.message)));
      return;
    }
    onError('');
    onAdded();
  }

  return (
    <div className="mt-4 grid gap-2 rounded-2xl border border-ink/10 p-3 text-sm">
      <p className="font-semibold">Add variant</p>
      <input
        aria-label="New variant label"
        className="rounded-xl border px-3 py-2"
        placeholder="Label"
        value={label}
        onChange={(event) => setLabel(event.target.value)}
      />
      <Field label="SKU" helpKey="products.sku">
        <input
          className="w-full rounded-xl border px-3 py-2"
          value={sku}
          onChange={(event) => setSku(event.target.value)}
        />
      </Field>
      <Field label="Status" helpKey="products.status">
        <select
          className="w-full rounded-xl border px-3 py-2"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
        >
          {['coming_soon', 'enquire_only', 'in_stock', 'low_stock', 'sold_out'].map((item) => (
            <option key={item} value={item}>
              {item.replaceAll('_', ' ')}
            </option>
          ))}
        </select>
      </Field>
      <Field label="MRP (Rs)" helpKey="products.mrp">
        <input
          className="w-full rounded-xl border px-3 py-2"
          inputMode="decimal"
          value={mrp}
          onChange={(event) => setMrp(event.target.value)}
        />
      </Field>
      <Field label="Selling price (Rs)" helpKey="products.price">
        <input
          className="w-full rounded-xl border px-3 py-2"
          inputMode="decimal"
          value={price}
          onChange={(event) => setPrice(event.target.value)}
        />
      </Field>
      <Field label="GST" helpKey="products.gst">
        <select
          className="w-full rounded-xl border px-3 py-2"
          value={gst}
          onChange={(event) => setGst(event.target.value)}
        >
          <option value="">GST</option>
          {GST_RATE_OPTIONS.map((option) => (
            <option key={option.bps} value={option.bps}>
              {option.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="HSN" helpKey="products.hsn">
        <input
          className="w-full rounded-xl border px-3 py-2"
          value={hsn}
          onChange={(event) => setHsn(event.target.value)}
        />
      </Field>
      <input
        aria-label="New variant weight"
        className="rounded-xl border px-3 py-2"
        inputMode="numeric"
        placeholder="Weight in grams"
        value={weight}
        onChange={(event) => setWeight(event.target.value)}
      />
      <button
        type="button"
        className="w-fit rounded-full border px-3 py-1"
        onClick={() => void add()}
      >
        Add variant
      </button>
    </div>
  );
}
