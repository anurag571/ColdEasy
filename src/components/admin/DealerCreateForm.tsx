import { useEffect, useState } from 'react';
import { callDealerDesk } from '../../lib/dealerDesk';
import { gstinChecksumOk, indianMobileE164 } from '../../lib/gstin';
import { INDIAN_STATES } from '../../lib/indianStates';
import { supabase } from '../../lib/supabase';
import { useAdminToast } from './ui/Toast';
import { Button, Card, Field } from './ui/primitives';

const inputClass = 'w-full min-w-0 rounded-xl border border-ink/15 bg-white px-3 py-2';

type Duplicate = { organisation_id: string; name: string };

export function DealerCreateForm({ onCreated }: { onCreated: (organisationId: string) => void }) {
  const toast = useAdminToast();
  const [name, setName] = useState('');
  const [type, setType] = useState<'dealer' | 'distributor'>('dealer');
  const [state, setState] = useState('Telangana');
  const [city, setCity] = useState('');
  const [gstin, setGstin] = useState('');
  const [contactName, setContactName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [territory, setTerritory] = useState<string[]>(['36']);
  const [manager, setManager] = useState('');
  const [managers, setManagers] = useState<{ id: string; full_name: string | null }[]>([]);
  const [gstinError, setGstinError] = useState('');
  const [duplicate, setDuplicate] = useState<Duplicate | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    supabase.from('admin_users').select('id, full_name').eq('is_active', true).order('full_name').then(({ data }) => {
      setManagers(data ?? []);
    });
  }, []);

  function payload(extra: Record<string, unknown> = {}) {
    const gstinValue = gstin.trim().toUpperCase();
    return {
      name: name.trim(),
      type,
      state,
      city: city.trim(),
      gstin: gstinValue || null,
      contact_name: contactName.trim(),
      mobile: indianMobileE164(mobile),
      email: email.trim() || null,
      territory_state_codes: territory,
      account_manager_id: manager || null,
      ...extra,
    };
  }

  function validate(): boolean {
    const gstinValue = gstin.trim();
    if (gstinValue && !gstinChecksumOk(gstinValue)) {
      setGstinError('GSTIN checksum is not valid');
      return false;
    }
    setGstinError('');
    if (!indianMobileE164(mobile)) {
      toast('Enter an Indian mobile', 'error');
      return false;
    }
    if (territory.length < 1) {
      toast('Choose at least one territory state', 'error');
      return false;
    }
    return true;
  }

  async function save() {
    if (!validate()) return;
    setSaving(true);
    setDuplicate(null);
    const result = await callDealerDesk({ action: 'create_dealer', dealer: payload() });
    setSaving(false);
    if (!result.ok) {
      toast(result.error ?? 'That could not be saved.', 'error');
      return;
    }
    const created = result.result as {
      existing?: boolean;
      organisation_id?: string;
      name?: string;
      contact_existing?: boolean;
      contact_name?: string | null;
    };
    if (created.existing && created.organisation_id && created.name) {
      setDuplicate({ organisation_id: created.organisation_id, name: created.name });
      return;
    }
    if (created.contact_existing) {
      toast(`Linked existing contact ${created.contact_name ?? ''} (name not changed)`);
    }
    if (created.organisation_id) onCreated(created.organisation_id);
  }

  async function makeDealer() {
    if (!duplicate || !validate()) return;
    setSaving(true);
    const result = await callDealerDesk({
      action: 'create_dealer',
      dealer: payload({ organisation_id: duplicate.organisation_id }),
    });
    setSaving(false);
    if (!result.ok) {
      toast(result.error ?? 'That could not be saved.', 'error');
      return;
    }
    const linked = result.result as { contact_existing?: boolean; contact_name?: string | null };
    if (linked.contact_existing) {
      toast(`Linked existing contact ${linked.contact_name ?? ''} (name not changed)`);
    }
    onCreated(duplicate.organisation_id);
  }

  return (
    <Card title="New dealer" className="mb-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Business name" required>
          <input id="dealer-business-name" className={inputClass} value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field label="Type" required>
          <select id="dealer-type" className={inputClass} value={type} onChange={(event) => setType(event.target.value as 'dealer' | 'distributor')}>
            <option value="dealer">Dealer</option>
            <option value="distributor">Distributor</option>
          </select>
        </Field>
        <Field label="State" required>
          <select
            id="dealer-state"
            className={inputClass}
            value={state}
            onChange={(event) => {
              const next = event.target.value;
              setState(next);
              const code = INDIAN_STATES.find((item) => item.name === next)?.code;
              if (code) setTerritory((current) => (current.length === 0 ? [code] : current));
            }}
          >
            {INDIAN_STATES.map((item) => <option key={item.code} value={item.name}>{item.name}</option>)}
          </select>
        </Field>
        <Field label="City" required>
          <input id="dealer-city" className={inputClass} value={city} onChange={(event) => setCity(event.target.value)} />
        </Field>
        <Field label="GSTIN" error={gstinError} help="Optional. Leave blank if they have no GSTIN yet.">
          <input id="dealer-gstin" className={inputClass} value={gstin} onChange={(event) => { setGstin(event.target.value); setGstinError(''); }} autoCapitalize="characters" />
        </Field>
        <Field label="Primary contact" required>
          <input id="dealer-contact-name" className={inputClass} value={contactName} onChange={(event) => setContactName(event.target.value)} />
        </Field>
        <Field label="Mobile" required help="+91">
          <input id="dealer-mobile" className={inputClass} inputMode="tel" value={mobile} onChange={(event) => setMobile(event.target.value)} />
        </Field>
        <Field label="Email">
          <input id="dealer-email" className={inputClass} type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
        </Field>
        <Field label="Account manager">
          <select id="dealer-account-manager" className={inputClass} value={manager} onChange={(event) => setManager(event.target.value)}>
            <option value="">None yet</option>
            {managers.map((person) => <option key={person.id} value={person.id}>{person.full_name ?? 'Staff'}</option>)}
          </select>
        </Field>
      </div>
      <fieldset className="mt-3">
        <legend className="text-sm text-ink">Territory states <span className="text-chilli">*</span></legend>
        <div className="mt-2 grid max-h-40 gap-1 overflow-auto sm:grid-cols-2">
          {INDIAN_STATES.map((item) => (
            <label key={item.code} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="dealer-territory"
                value={item.code}
                checked={territory.includes(item.code)}
                onChange={(event) => {
                  setTerritory((current) => event.target.checked ? [...current, item.code] : current.filter((code) => code !== item.code));
                }}
              />
              {item.name}
            </label>
          ))}
        </div>
      </fieldset>
      {duplicate ? (
        <div className="mt-4 rounded-2xl border border-marigold bg-marigold-light px-4 py-3 text-sm text-ink">
          <p>Already in Customers: {duplicate.name}</p>
          <Button className="mt-3" type="button" loading={saving} onClick={() => void makeDealer()}>Make this a dealer</Button>
        </div>
      ) : (
        <div className="mt-4">
          <Button type="button" loading={saving} onClick={() => void save()}>Save dealer</Button>
        </div>
      )}
    </Card>
  );
}
