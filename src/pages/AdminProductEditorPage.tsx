import { useEffect, useMemo, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage } from '../components/admin/AdminBits';
import { useRememberAdminReturn } from '../lib/adminReturn';
import { highlightError, moveSpec, specSavePayload, type SpecDraft } from '../lib/adminDesk';
import { guardMessage, seoCounter, shouldBlockLeave } from '../lib/staffCopy';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';

type Tab = 'details' | 'variants' | 'specs' | 'highlights' | 'faqs' | 'history';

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
  stock_qty: number;
  status: string;
  is_default: boolean;
  archived_at: string | null;
};

type Product = {
  id: string;
  slug: string;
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
  const owner = session.status === 'ready' && (session.role === 'owner' || session.role === 'developer');
  const [tab, setTab] = useState<Tab>('details');
  const [product, setProduct] = useState<Product | null>(null);
  const [saved, setSaved] = useState('');
  const [error, setError] = useState('');
  const [dirty, setDirty] = useState(false);
  const [specs, setSpecs] = useState<SpecDraft[]>([]);
  const [highlights, setHighlights] = useState<Array<{ text: string; claim_id: string }>>([]);
  const [faqs, setFaqs] = useState<Array<{ question: string; answer: string }>>([]);
  const [history, setHistory] = useState<Array<{ at: string; table_name?: string; actor_name: string | null; action: string; changed_columns: string[] }>>([]);
  const [rebuild, setRebuild] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase || session.status !== 'ready') return;
    supabase
      .from('products')
      .select('id, slug, name, range_group, short_description, best_for, not_for, is_published, archived_at, seo_title, seo_description, spec_sheet_path, product_variants(id, sku, variant_label, mrp_paise, price_paise, gst_rate_bps, hsn_code, price_floor_paise, emi_eligible, weight_g, stock_qty, status, is_default, archived_at)')
      .eq('slug', slug)
      .maybeSingle()
      .then(({ data, error: queryError }) => {
        if (queryError || !data) {
          setError(queryError ? guardMessage(queryError.message) : 'Product not found.');
          return;
        }
        setProduct(data as Product);
        if (!supabase) return;
        const productId = (data as Product).id;
        supabase.from('product_specs').select('section, label, value, sort_order').eq('product_id', productId).is('variant_id', null).order('sort_order').then(({ data: specRows }) => {
          setSpecs((specRows ?? []).map((row) => ({ section: row.section, label: row.label, value: row.value })));
        });
        supabase.from('product_highlights').select('text, claim_id, sort_order').eq('product_id', productId).is('variant_id', null).order('sort_order').then(({ data: highlightRows }) => {
          setHighlights((highlightRows ?? []).map((row) => ({ text: row.text, claim_id: row.claim_id ?? '' })));
        });
        supabase.from('faqs').select('question, answer, sort_order').eq('product_id', productId).order('sort_order').then(({ data: faqRows }) => {
          setFaqs((faqRows ?? []).map((row) => ({ question: row.question, answer: row.answer })));
        });
      });
    supabase
      .from('site_rebuilds')
      .select('triggered_at')
      .eq('status', 'triggered')
      .order('triggered_at', { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => setRebuild(data?.triggered_at ?? null));
  }, [session.status, slug]);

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
    () => (product?.product_variants ?? []).filter((variant) => !variant.archived_at && (variant.gst_rate_bps == null || !variant.hsn_code)),
    [product],
  );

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
          setError(guardMessage(rpcError.message));
          return;
        }
      } else {
        const { error: deleteError } = await supabase.from('product_specs').delete().eq('product_id', product.id).is('variant_id', null);
        if (deleteError) {
          setError(guardMessage(deleteError.message));
          return;
        }
        if (specs.length > 0) {
          const { error: insertError } = await supabase.from('product_specs').insert(specSavePayload(specs).map((row) => ({ ...row, product_id: product.id })));
          if (insertError) {
            setError(guardMessage(insertError.message));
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
      const { error: deleteError } = await supabase.from('product_highlights').delete().eq('product_id', product.id).is('variant_id', null);
      if (deleteError) {
        setError(guardMessage(deleteError.message));
        return;
      }
      if (highlights.length > 0) {
        const { error: insertError } = await supabase.from('product_highlights').insert(
          highlights.map((row, index) => ({ product_id: product.id, text: row.text.trim(), claim_id: row.claim_id.trim() || null, sort_order: index * 10 })),
        );
        if (insertError) {
          setError(guardMessage(insertError.message));
          return;
        }
      }
    } else if (tab === 'faqs') {
      const { error: deleteError } = await supabase.from('faqs').delete().eq('product_id', product.id);
      if (deleteError) {
        setError(guardMessage(deleteError.message));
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
          setError(guardMessage(insertError.message));
          return;
        }
      }
    } else {
      const { error: updateError } = await supabase.from('products').update({
        name: product.name,
        short_description: product.short_description,
        best_for: product.best_for,
        not_for: product.not_for,
        seo_title: product.seo_title,
        seo_description: product.seo_description,
        spec_sheet_path: product.spec_sheet_path,
      }).eq('id', product.id);
      if (updateError) {
        setError(guardMessage(updateError.message));
        return;
      }
    }
    setDirty(false);
    setSaved('Live on the site now. Search listing updates in about 10 minutes.');
  }

  async function setFlag(patchRow: { is_published?: boolean; archived_at?: string | null }) {
    if (!supabase || !product) return;
    const { error: updateError } = await supabase.from('products').update(patchRow).eq('id', product.id);
    if (updateError) {
      setError(guardMessage(updateError.message));
      return;
    }
    setProduct({ ...product, ...patchRow, is_published: patchRow.archived_at ? false : patchRow.is_published ?? product.is_published });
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
        setError(guardMessage(rpcError.message));
        return;
      }
      collected.push(...((data ?? []) as typeof history).map((row) => ({ ...row, table_name: table })));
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
      <AdminPage title={product.name} help={product.archived_at ? 'Archived' : product.is_published ? 'Published' : 'Hidden'}>
        <div className="mb-4 flex flex-wrap gap-2">
          {(['details', 'variants', 'specs', 'highlights', 'faqs', 'history'] as Tab[]).map((item) => (
            <button key={item} type="button" className={`rounded-full px-3 py-1 text-sm ${tab === item ? 'bg-ink text-cream' : 'border border-ink/15'}`} onClick={() => (item === 'history' ? loadHistory() : setTab(item))}>
              {item}
            </button>
          ))}
        </div>
        {tab === 'details' && (
          <div className="space-y-3">
            <label className="block text-sm">Name<input className="mt-1 w-full rounded-xl border px-3 py-2" value={product.name} onChange={(event) => patch({ name: event.target.value })} /></label>
            <label className="block text-sm">Slug<input className="mt-1 w-full rounded-xl border px-3 py-2" value={product.slug} readOnly /></label>
            <label className="block text-sm">Short description<textarea className="mt-1 w-full rounded-xl border px-3 py-2" value={product.short_description ?? ''} onChange={(event) => patch({ short_description: event.target.value })} /></label>
            <label className="block text-sm">SEO title ({titleCount.used}/{titleCount.limit})<input className="mt-1 w-full rounded-xl border px-3 py-2" value={product.seo_title ?? ''} onChange={(event) => patch({ seo_title: event.target.value })} /></label>
            <label className="block text-sm">SEO description ({descriptionCount.used}/{descriptionCount.limit})<textarea className="mt-1 w-full rounded-xl border px-3 py-2" value={product.seo_description ?? ''} onChange={(event) => patch({ seo_description: event.target.value })} /></label>
            <div className="rounded-2xl border border-ink/10 p-3 text-sm">
              <p className="text-leaf">{previewTitle || 'Title'}</p>
              <p className="text-ink-60">{previewBody || 'Description'}</p>
            </div>
            <label className="block text-sm">Spec sheet path<input className="mt-1 w-full rounded-xl border px-3 py-2" value={product.spec_sheet_path ?? ''} onChange={(event) => patch({ spec_sheet_path: event.target.value })} /></label>
          </div>
        )}
        {tab === 'variants' && (
          <ul className="space-y-3">
            {(product.product_variants ?? []).map((variant) => (
              <li key={variant.id} className="rounded-2xl border border-ink/10 p-3 text-sm">
                <p className="font-semibold">{variant.sku} {variant.variant_label ?? ''}</p>
                <label className="mt-2 block">Price in paise
                  <input
                    className="mt-1 w-full rounded-xl border px-3 py-2"
                    inputMode="numeric"
                    defaultValue={variant.price_paise ?? ''}
                    onBlur={async (event) => {
                      if (!supabase) return;
                      const next = Number(event.target.value);
                      if (!Number.isInteger(next) || next === variant.price_paise) return;
                      const { error: priceError } = await supabase.from('product_variants').update({ price_paise: next }).eq('id', variant.id);
                      setError(priceError ? guardMessage(priceError.message) : '');
                      if (!priceError) setSaved('Live on the site now. Search listing updates in about 10 minutes.');
                    }}
                  />
                </label>
                <p>MRP {variant.mrp_paise ?? '—'} · floor {variant.price_floor_paise ?? '—'} · operations can move the price by at most 10%.</p>
                <p>GST {variant.gst_rate_bps ?? 'missing'} · HSN {variant.hsn_code ?? 'missing'} · stock {variant.stock_qty}</p>
                {(variant.gst_rate_bps == null || !variant.hsn_code) && (
                  <p className="text-chilli">Can't be sold online: GST rate / HSN missing</p>
                )}
                {!owner && <p className="text-ink-60">GST, HSN, MRP, SKU and the price floor are locked. Ask Vishal.</p>}
                <a className="text-leaf underline" href={`/#/admin/inventory`}>Adjust stock</a>
              </li>
            ))}
            {missingTax.length > 0 && <p className="text-sm text-chilli">{missingTax.length} variant{missingTax.length === 1 ? '' : 's'} cannot be sold online.</p>}
          </ul>
        )}
        {tab === 'specs' && (
          <div className="space-y-3">
            {['measurements', 'features_specs', 'materials_care'].map((section) => (
              <section key={section}>
                <h3 className="text-xs font-bold uppercase">{section.replaceAll('_', ' ')}</h3>
                {specs.map((row, index) => row.section === section && (
                  <div key={`${section}-${index}`} className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                    <input aria-label={`${section} label ${index}`} className="rounded-xl border px-3 py-2 text-sm" value={row.label} onChange={(event) => { setSpecs((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, label: event.target.value } : item)); setDirty(true); }} />
                    <input aria-label={`${section} value ${index}`} className="rounded-xl border px-3 py-2 text-sm" value={row.value} onChange={(event) => { setSpecs((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, value: event.target.value } : item)); setDirty(true); }} />
                    <span className="flex gap-1">
                      <button type="button" className="rounded-full border px-2 text-xs" onClick={() => { setSpecs((current) => moveSpec(current, index, -1)); setDirty(true); }}>Up</button>
                      <button type="button" className="rounded-full border px-2 text-xs" onClick={() => { setSpecs((current) => moveSpec(current, index, 1)); setDirty(true); }}>Down</button>
                      <button type="button" className="rounded-full border px-2 text-xs" onClick={() => { setSpecs((current) => current.filter((_, itemIndex) => itemIndex !== index)); setDirty(true); }}>Delete</button>
                    </span>
                  </div>
                ))}
                <button type="button" className="mt-2 text-sm text-leaf underline" onClick={() => { setSpecs((current) => [...current, { section, label: '', value: '' }]); setDirty(true); }}>Add row</button>
              </section>
            ))}
          </div>
        )}
        {tab === 'highlights' && (
          <div className="space-y-2">
            {highlights.map((row, index) => (
              <div key={index} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                <input aria-label={`Highlight ${index}`} className="rounded-xl border px-3 py-2 text-sm" value={row.text} onChange={(event) => { setHighlights((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, text: event.target.value } : item)); setDirty(true); setError(highlightError(event.target.value) ?? ''); }} />
                <input aria-label={`Claim ${index}`} className="rounded-xl border px-3 py-2 text-sm" placeholder="Claim id" value={row.claim_id} onChange={(event) => { setHighlights((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, claim_id: event.target.value } : item)); setDirty(true); }} />
                <span className="flex gap-1">
                  <button type="button" className="rounded-full border px-2 text-xs" onClick={() => { setHighlights((current) => moveSpec(current, index, -1)); setDirty(true); }}>Up</button>
                  <button type="button" className="rounded-full border px-2 text-xs" onClick={() => { setHighlights((current) => moveSpec(current, index, 1)); setDirty(true); }}>Down</button>
                  <button type="button" className="rounded-full border px-2 text-xs" onClick={() => { setHighlights((current) => current.filter((_, itemIndex) => itemIndex !== index)); setDirty(true); }}>Delete</button>
                </span>
              </div>
            ))}
            <button type="button" className="text-sm text-leaf underline" onClick={() => { setHighlights((current) => [...current, { text: '', claim_id: '' }]); setDirty(true); }}>Add highlight</button>
          </div>
        )}
        {tab === 'faqs' && (
          <div className="space-y-2">
            {faqs.map((row, index) => (
              <div key={index} className="grid gap-2">
                <input aria-label={`Question ${index}`} className="rounded-xl border px-3 py-2 text-sm" value={row.question} onChange={(event) => { setFaqs((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, question: event.target.value } : item)); setDirty(true); }} />
                <textarea aria-label={`Answer ${index}`} className="rounded-xl border px-3 py-2 text-sm" value={row.answer} onChange={(event) => { setFaqs((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, answer: event.target.value } : item)); setDirty(true); }} />
                <span className="flex gap-1">
                  <button type="button" className="rounded-full border px-2 text-xs" onClick={() => { setFaqs((current) => moveSpec(current, index, -1)); setDirty(true); }}>Up</button>
                  <button type="button" className="rounded-full border px-2 text-xs" onClick={() => { setFaqs((current) => moveSpec(current, index, 1)); setDirty(true); }}>Down</button>
                  <button type="button" className="rounded-full border px-2 text-xs" onClick={() => { setFaqs((current) => current.filter((_, itemIndex) => itemIndex !== index)); setDirty(true); }}>Delete</button>
                </span>
              </div>
            ))}
            <button type="button" className="text-sm text-leaf underline" onClick={() => { setFaqs((current) => [...current, { question: '', answer: '' }]); setDirty(true); }}>Add FAQ</button>
          </div>
        )}
        {tab === 'history' && (
          <ul className="space-y-2 text-sm">
            {history.map((row) => (
              <li key={`${row.table_name}-${row.at}-${row.action}`}>{row.at} · {row.table_name} · {row.actor_name ?? 'Someone'} · {row.action} · {row.changed_columns.join(', ')}</li>
            ))}
            {history.length === 0 && <li>No history yet.</li>}
          </ul>
        )}
        {error && <p className="mt-3 text-sm text-chilli">{error}</p>}
        {saved && <p className="mt-3 text-sm text-leaf">{saved}</p>}
        {rebuild && <p className="mt-1 text-xs text-ink-60">Last site rebuild {rebuild}</p>}
        <div className="sticky bottom-16 mt-4 flex flex-wrap gap-2 bg-sand py-2">
          <button type="button" className="rounded-full bg-leaf px-4 py-2 text-sm font-semibold text-white" onClick={save}>Save</button>
          <button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={() => window.location.reload()}>Discard</button>
          {owner && !product.is_published && !product.archived_at && <button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={() => setFlag({ is_published: true })}>Publish</button>}
          {owner && product.is_published && <button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={() => setFlag({ is_published: false })}>Hide</button>}
          {owner && !product.archived_at && <button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={() => setFlag({ archived_at: new Date().toISOString(), is_published: false })}>Archive</button>}
          {owner && product.archived_at && <button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={() => setFlag({ archived_at: null })}>Restore</button>}
        </div>
      </AdminPage>
    </AdminLayout>
  );
}
