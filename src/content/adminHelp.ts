/**
 * Every admin help sentence lives here.
 * Keys are page.field. Pages read them through helpFor and pageHelp.
 */

export type HelpCopy = {
  label: string;
  hint?: string;
  info?: string;
};

type RoleCopy = { hint?: string; info?: string };

type FieldCopy = HelpCopy & {
  roles?: Partial<Record<'owner' | 'marketing', RoleCopy>>;
};

export const COUPON_LIMIT_COPY = {
  percent: 'Above 15% the owner must activate.',
  flat: 'Above Rs 2,000 the owner must activate.',
  uses: 'Above 500 uses the owner must activate.',
} as const;

const FIELDS: Record<string, FieldCopy> = {
  'coupons.code': {
    label: 'Code',
    hint: 'The word the buyer types at checkout.',
    info: 'Buyers enter this word at checkout. Example: MANGO10. A wrong word simply does not apply.',
  },
  'coupons.campaign': {
    label: 'Campaign',
    hint: 'Which push this code belongs to.',
    info: 'A name for this post or season, so you can tell codes apart. Example: mango june. It is not the web link.',
  },
  'coupons.kind': {
    label: 'Kind',
    hint: 'Percent off, or a fixed rupee amount.',
    info: 'Percent takes a share of the order, then stops at the cap. Flat takes the same rupees off every qualifying order.',
  },
  'coupons.percent': {
    label: 'Percent',
    hint: 'Share taken off before the cap.',
    info: 'Percent off the order, before the cap. Example: 10% of Rs 8,000 is Rs 800.',
    roles: {
      marketing: {
        hint: 'Up to 15% you can activate yourself.',
        info: 'Up to 15% you can activate yourself; above that the owner must activate. Example: 10% of Rs 8,000 is Rs 800.',
      },
      owner: {
        info: 'You can turn on any percent. Example: 10% of Rs 8,000 is Rs 800. A cap can cut that further.',
      },
    },
  },
  'coupons.cap': {
    label: 'Cap',
    hint: 'Most rupees off a single order.',
    info: '10% of Rs 8,000 is Rs 800, so a Rs 500 cap gives Rs 500 off. Without a cap the full percent would apply.',
  },
  'coupons.flat': {
    label: 'Flat amount',
    hint: 'Rupees off every qualifying order.',
    info: 'The same rupees come off each order that qualifies. Example: Rs 500 off. There is no separate cap.',
    roles: {
      marketing: {
        hint: 'Up to Rs 2,000 you can activate yourself.',
        info: 'Up to Rs 2,000 you can activate yourself. Above that the owner must activate. Example: Rs 500 off.',
      },
    },
  },
  'coupons.uses': {
    label: 'Uses',
    hint: 'How many orders can use this code.',
    info: 'The code stops when this many orders have used it. Example: 100 orders.',
    roles: {
      marketing: {
        hint: 'Up to 500 uses you can activate yourself.',
        info: 'Up to 500 uses you can activate yourself. Above that the owner must activate.',
      },
    },
  },
  'coupons.days': {
    label: 'Days',
    hint: 'How long it stays open. Max 90.',
    info: 'Count from the start date. The end cannot be more than 90 days later. A shorter window is fine.',
  },
  'coupons.starts': {
    label: 'Starts',
    hint: 'The first day the code works.',
    info: 'Before this date the code has not started. The default is today. A live code cannot change this.',
  },
  'coupons.ends': {
    label: 'Ends',
    hint: 'The last day the code works.',
    info: 'After this moment the code stops. On a live code, this and the use limit are the only edits.',
  },
  'coupons.minOrder': {
    label: 'Minimum order',
    hint: 'Order must reach this before the code.',
    info: 'Rs 0 means any order. Rs 5,000 means a smaller cart cannot use the code. This is not the discount.',
  },
  'coupons.perCustomer': {
    label: 'Uses per customer',
    hint: 'How many times one phone can use it.',
    info: 'The default is 1, so each phone gets the code once. The count is paid orders on that phone.',
  },
  'coupons.products': {
    label: 'Applies to',
    hint: 'All products, or only the ones you pick.',
    info: 'All products means every item on sale. Pick products when the code is for one box. A mismatch will not apply.',
  },
  'coupons.firstOrder': {
    label: 'First order only',
    hint: 'Only a phone that has never ordered.',
    info: 'Turn this on for a first purchase. A phone that already has an order cannot use the code.',
  },
  'coupons.notes': {
    label: 'Notes',
    hint: 'Only staff see this note.',
    info: 'A reminder for the team. Buyers never see it. It does not change the discount.',
  },
  'coupons.status': {
    label: 'Status',
    hint: 'Live codes only change the end or uses.',
    info: 'Draft is off the site. Activate turns it on. Pause stops it for now. End closes it. A live code cannot change the amount.',
  },
  'coupons.page': {
    label: 'Page',
    hint: 'Where this link opens.',
    info: 'Home, or one product page. The code is still checked at checkout, not on that page.',
  },
  'coupons.source': {
    label: 'Source',
    hint: 'Which post or channel this link is for.',
    info: 'Instagram, Facebook, WhatsApp, or YouTube. It tells you which post or channel the buyer came from.',
  },
  'coupons.linkCampaign': {
    label: 'Campaign name',
    hint: 'A name for this post, for your report.',
    info: 'Example: mango reel 1. It is stored with the order so you can see which post sold.',
  },
  'products.price': {
    label: 'Selling price',
    hint: 'What the buyer pays today.',
    info: 'This is the selling price, not the printed price. It must stay at or above the floor. Example: Rs 8,000.',
  },
  'products.mrp': {
    label: 'MRP',
    hint: 'The printed price before any offer.',
    info: 'Shown crossed out when it is higher than the selling price. Example: MRP Rs 9,000, selling price Rs 8,000.',
  },
  'products.floor': {
    label: 'Floor',
    hint: 'The lowest price staff may use.',
    info: 'Quotations and price edits cannot go under this. A price under the floor waits for the owner.',
  },
  'products.gst': {
    label: 'GST',
    hint: 'Tax rate. Confirm with your CA.',
    info: 'Choose 0, 5, 18, or 40 percent. Confirm with your CA before you sell. The rate is stored on the item.',
  },
  'products.hsn': {
    label: 'HSN',
    hint: 'Goods code. Confirm with your CA.',
    info: 'Four to eight digits. A buyable item needs one. Confirm with your CA. A wrong code does not change the price here.',
  },
  'products.sku': {
    label: 'SKU',
    hint: 'Locks after the first sale.',
    info: 'The item code on orders and stock. After the first sale it cannot change, so old orders stay tied to it.',
  },
  'products.status': {
    label: 'Status',
    hint: 'In stock, coming soon, or sold out.',
    info: 'In stock can be bought. Coming soon is visible but not for sale. Sold out stays on the page and cannot be bought.',
  },
  'products.publish': {
    label: 'Publish checklist',
    hint: 'What must be done before it goes live.',
    info: 'A main photo, photo descriptions, a short description, one variant, and price, MRP, GST, and HSN on anything in stock.',
  },
  'products.photos': {
    label: 'Photos',
    hint: 'First photo is the main one.',
    info: 'Use a photo at least 800 px on the long side, up to 15 MB. Gallery order is the order you set. The first, or the one marked main, is the main photo.',
  },
  'quotes.validity': {
    label: 'Valid for days',
    hint: 'Days the buyer can still accept.',
    info: 'After this the quotation expires. Example: 15 days from today. Send a new version if they need longer.',
  },
  'quotes.advance': {
    label: 'Advance percent',
    hint: 'Share they pay before dispatch.',
    info: 'Example: 50 means half now and the rest later. 100 means they pay the full amount before you dispatch.',
  },
  'quotes.discount': {
    label: 'Discount',
    hint: 'Over the limit, the owner must approve.',
    info: 'More than 10% off, or a total above Rs 5,00,000, needs the owner before it can be sent. This page does not decide it.',
  },
  'quotes.place': {
    label: 'Place of supply',
    hint: 'State used for the tax split.',
    info: 'Usually the delivery state. Tick the box to use the organisation state instead. Confirm with your CA if you are unsure.',
  },
  'quotes.send': {
    label: 'Sending',
    hint: 'Mark sent, email, or copy a message.',
    info: 'Mark sent only records that you shared it. Send email delivers it. Copy WhatsApp copies the text for you to paste.',
  },
  'quotes.revise': {
    label: 'Revise',
    hint: 'Next version of this same quotation.',
    info: 'Revise keeps the number and adds a version. A new quotation is a different deal, with its own number.',
  },
  'orders.status': {
    label: 'Order status',
    hint: 'Each step is set by an action.',
    info: 'Pending payment is waiting. Verifying is unconfirmed. Part paid is some money. Paid, packed, dispatched, and delivered follow. Cancelled stops it.',
  },
  'orders.paid': {
    label: 'Paid',
    hint: 'Paid follows a confirmed payment.',
    info: 'You cannot set Paid by hand. Record the payment, then the owner verifies it. That is what marks the order paid.',
  },
  'orders.utr': {
    label: 'Bank reference',
    hint: 'The bank reference for this payment.',
    info: 'Paste the transfer reference or cheque number. Cash does not need one. A wrong reference is hard to match later.',
  },
  'orders.proof': {
    label: 'Proof',
    hint: 'A photo or file of the payment.',
    info: 'Upload the receipt or screenshot. The owner uses it when they confirm the money arrived in the bank.',
  },
  'orders.verify': {
    label: 'Verify',
    hint: 'Owner confirms the money arrived.',
    info: 'Only the owner can verify. Until then the order is not treated as paid. Check the bank, then confirm.',
  },
  'orders.refund': {
    label: 'Refund',
    hint: 'Requested until the money goes back.',
    info: 'Requested means the buyer is owed money. Record the refund when you send it, and the status becomes refunded.',
  },
  'dealers.status': {
    label: 'Dealer status',
    hint: 'Applicant through to terminated.',
    info: 'Applicant is new. Onboarding is collecting papers. Active can buy. Suspended is paused. Terminated is closed.',
  },
  'dealers.tier': {
    label: 'Price tier',
    hint: 'Which price list this dealer gets.',
    info: 'The tier sets their price off the selling price. No tier means they do not have dealer prices yet.',
  },
  'dealers.exclusive': {
    label: 'Exclusive territory',
    hint: 'No other dealer in this area.',
    info: 'Turn this on when this dealer is the only one for that state or district. Leave it off if the area is shared.',
  },
  'dealers.activate': {
    label: 'Activation',
    hint: 'All of these must be in place.',
    info: 'GSTIN, a primary contact, a site, a price tier, an agreement start date, and a verified agreement. Missing any one blocks activation.',
  },
  'dealers.documents': {
    label: 'Documents',
    hint: 'Private. Not shown to every role.',
    info: 'Agreement and other files stay on this desk. Marketing and support do not see them. Open a file only when you need it.',
  },
  'leads.status': {
    label: 'Lead status',
    hint: 'Where this conversation stands.',
    info: 'New is untouched. Contacted means you replied. Qualified is a real buyer. Won or lost is finished. Spam is ignored.',
  },
  'leads.followUp': {
    label: 'Follow-up',
    hint: 'When you will contact them again.',
    info: 'Pick tomorrow, three days, or next Monday. When that time arrives, the lead shows under follow-ups due.',
  },
  'leads.owner': {
    label: 'Owner',
    hint: 'The person who must reply.',
    info: 'Assign a staff member so the lead is not left open. Unassigned means nobody has it yet.',
  },
  'leads.convert': {
    label: 'Convert to dealer',
    hint: 'Turns this lead into a dealer.',
    info: 'For distributor and partner leads. It creates an applicant on the dealer desk. It does not activate them.',
  },
  'leads.quote': {
    label: 'Create quote',
    hint: 'Starts a quotation from this lead.',
    info: 'Opens a new quotation for bulk, product, partner, distributor, and contact leads. Other types stay on the lead.',
  },
  'customers.dealer': {
    label: 'Make dealer',
    hint: 'Makes this organisation a dealer.',
    info: 'This creates an applicant. You still finish onboarding and activation on the dealer page.',
  },
  'team.role': {
    label: 'Role',
    hint: 'What this person is allowed to do.',
    info: 'Owner approves. Operations runs orders. Marketing writes codes. Support replies. Reviewer looks. Developer builds the site.',
  },
  'team.signin': {
    label: 'Two-step sign-in',
    hint: 'Password plus an authenticator code.',
    info: 'Staff sign-in asks for a password, then a 6-digit code from an authenticator app. Both are required.',
  },
  'settings.privacyDays': {
    label: 'Data request days',
    hint: 'Days until a privacy request is due.',
    info: 'New privacy requests use this many days. Default is 30. Allowed 1 to 90. The desk turns red after that date.',
  },
  'settings.checkout': {
    label: 'Online checkout',
    hint: "When off, customers can browse and enquire but can't pay online.",
    info: 'Off means people can look and send an enquiry. They cannot pay on the site. Turning it on asks you to confirm. Only the owner can change it.',
  },
  'settings.rebuild': {
    label: 'Share previews',
    hint: 'Happens on its own within 10 minutes after a price or product change.',
    info: 'This asks Google and link previews to pick up a price or product change now. The same update also happens on its own.',
  },
  'privacy.due': {
    label: 'Deadline',
    hint: 'Green, amber, then red when late.',
    info: 'More than 7 days left is on time. Inside 7 days is close. Past the due date is overdue.',
  },
  'home.leads_new_overdue': {
    label: 'New leads waiting',
    hint: 'Waiting past the reply time. Opens overdue leads.',
  },
  'home.leads_privacy_open': {
    label: 'Privacy requests open',
    hint: 'Privacy leads still open. Opens those leads.',
  },
  'home.low_stock': {
    label: 'Low stock',
    hint: 'Stock is under the warning level. Opens low stock.',
  },
  'home.out_of_stock': {
    label: 'Wrong stock status',
    hint: 'Marked in stock at zero. Opens that stock list.',
  },
  'home.follow_ups_due': {
    label: 'Follow-ups due',
    hint: 'Follow-up date has arrived. Opens those leads.',
  },
  'home.leads_unassigned': {
    label: 'Unassigned leads',
    hint: 'Nobody owns these new leads. Opens unassigned.',
  },
  'home.products_draft_ready': {
    label: 'Drafts ready to publish',
    hint: 'Checklist is complete. Opens products to publish.',
  },
  'home.products_missing_photos': {
    label: 'Products missing a main photo',
    hint: 'No main photo yet. Opens the product list.',
  },
  'home.variants_missing_tax': {
    label: 'Variants missing tax',
    hint: 'GST or HSN is missing. Opens products.',
  },
  'home.data_requests_open': {
    label: 'Data requests open',
    hint: 'Privacy requests still open. Opens the privacy desk.',
  },
  'home.data_requests_due_7d': {
    label: 'Data requests due soon',
    hint: 'Due within seven days. Opens the privacy desk.',
  },
  'home.data_requests_overdue': {
    label: 'Data requests overdue',
    hint: 'The due date has passed. Opens the privacy desk.',
  },
  'home.quotes_pending_approval': {
    label: 'Quotations awaiting approval',
    hint: 'Owner must approve before sending. Opens those quotes.',
  },
  'home.payments_to_verify': {
    label: 'Payments to verify',
    hint: 'Recorded payments not confirmed. Opens payments.',
  },
  'home.quotes_expiring_7d': {
    label: 'Quotations expiring',
    hint: 'Sent quotes almost expired. Opens those quotes.',
  },
  'home.to_pack': {
    label: 'Orders to pack',
    hint: 'Paid orders ready to pack. Opens orders to pack.',
  },
  'home.pack_overdue': {
    label: 'Packing overdue',
    hint: 'Packing has waited too long. Opens orders to pack.',
  },
  'home.to_ship': {
    label: 'Orders to ship',
    hint: 'Packed, waiting for a courier. Opens orders to ship.',
  },
  'home.ship_overdue': {
    label: 'Shipping overdue',
    hint: 'Shipping has waited too long. Opens orders to ship.',
  },
  'home.refunds_requested': {
    label: 'Refunds to record',
    hint: 'Refunds the owner must record. Opens done orders.',
  },
  'home.oversold': {
    label: 'Oversold orders',
    hint: 'A sale could not take full stock. Opens all orders.',
  },
  'home.coupons_ending_2d': {
    label: 'Coupon ending',
    hint: 'This code stops within two days. Opens coupons.',
  },
  'home.coupons_90_used': {
    label: 'Coupon almost used up',
    hint: 'At least 90% of uses are taken. Opens coupons.',
  },
  'home.dealer_followups_due': {
    label: 'Dealer follow-up due',
    hint: 'Dealer follow-up date is here. Opens dealers.',
  },
  'home.dealer_documents_expiring': {
    label: 'Dealer documents expiring',
    hint: 'A dealer file expires within 30 days. Opens dealers.',
  },
  'home.distributor_leads_unconverted': {
    label: 'Distributor leads',
    hint: 'Distributor leads still waiting. Opens those leads.',
  },
  'home.alerts_failed_24h': {
    label: 'Failed alerts',
    hint: 'A lead alert failed or was held. Opens alerts.',
  },
};

const PAGES: Record<string, string[]> = {
  home: [
    'Each card is a job that is waiting. The number is how many.',
    'The line under the title says what it means and which page opens.',
    'A card only shows when the count is above zero.',
    'The four tiles are pack, payments, overdue leads, and quotations waiting for the owner.',
  ],
  coupons: [
    'A code is a word the buyer types at checkout. The site works out the discount.',
    'Percent takes a share off, up to a rupee cap. Flat takes a fixed number of rupees off.',
    'A code can run for at most 90 days, and each phone can use it only as many times as you set.',
    'Draft is hidden. Activate puts it on the site. Pause stops it. End closes it.',
    'A live code can only change its end date or how many times it can be used.',
    'The campaign link records which post or channel the buyer came from.',
  ],
  products: [
    'Price is what the buyer pays. MRP is the printed price. The floor is the lowest price staff may use.',
    'GST is 0, 5, 18, or 40 percent. Confirm the rate with your CA. HSN is the goods code. Confirm that with your CA too.',
    'The item code locks after the first sale, so later orders keep the same code.',
    'In stock can be bought. Coming soon is not for sale yet. Sold out stays on the page but cannot be bought.',
    'Publish needs a main photo, a short description, and price, MRP, GST, and HSN on anything you sell.',
    'Photos should be at least 800 px on the long side and 15 MB or smaller. The first photo is the main one.',
  ],
  quotes: [
    'Valid for days is how long the buyer can accept this quotation.',
    'Advance percent is the share they pay before you dispatch. The rest follows the balance days.',
    'A line more than 10% off, or a quotation over Rs 5,00,000, waits for the owner. This page does not decide the discount.',
    'Place of supply is the state used for the tax split. It follows the delivery site unless you choose the organisation state.',
    'Mark sent records that you shared it. Send email posts it. Copy WhatsApp only copies the message.',
    'Revise keeps this quotation and makes the next version. A new quotation is a separate deal.',
  ],
  orders: [
    'Pending payment is waiting for money. Payment failed or expired means that attempt did not clear.',
    'Verifying means a payment was recorded and the owner has not confirmed it yet.',
    'Part paid is some of the total. Paid means the balance is clear, and only a confirmed payment can set that.',
    'Packed is ready. Dispatched has a courier. Delivered is with the buyer. Cancelled stops the order.',
    'Record a payment with the bank reference and a proof file. The owner verifies it against the bank.',
    'A refund starts as requested. It becomes refunded when the money is recorded as sent back.',
  ],
  payments: [
    'Record the amount, the bank reference, and a proof file. That does not mark the order paid.',
    'Only the owner can verify a payment, after checking it against the bank.',
    'You cannot set Paid by hand. Paid follows a verified payment.',
    'A refund stays requested until the money is recorded as sent back. Then it is refunded.',
  ],
  dealers: [
    'Applicant is a new request. Onboarding means you are collecting GSTIN, a contact, a site, and the agreement.',
    'Active can buy at their tier price. Suspended is paused. Terminated is closed.',
    'The tier is their price list. An exclusive territory means no other dealer for that area.',
    'Activation needs a GSTIN, a primary contact, a site, a price tier, an agreement start, and a verified agreement.',
    'Documents stay private to this desk. Marketing and support do not see the file list.',
  ],
  leads: [
    'New has not been contacted. Contacted means you replied. Qualified is a real buyer. Won or lost is closed. Spam is ignored.',
    'The follow-up date is when you will call or write again. Due means that date has arrived.',
    'The owner is the staff member who must reply. Unassigned means nobody has it yet.',
    'Convert to dealer turns a distributor or partner lead into an applicant. It does not activate them.',
    'Create quote opens a new quotation for bulk, product, partner, distributor, and contact leads.',
  ],
  customers: [
    'People and organisations are the buyers behind leads, quotations, and orders.',
    'Open a person or an organisation to see what is linked to them.',
    'Make dealer turns an organisation into an applicant. Activation still happens on the dealer page.',
    'Follow-up, status, and owner for a conversation live on the lead, not on this list.',
  ],
  team: [
    'Owner approves large discounts and payments, and changes shop settings.',
    'Operations runs orders, stock, and quotations. Marketing writes codes and product pages.',
    'Support reads and replies. Reviewer can look. Developer is for the people who build the site.',
    'Every staff sign-in needs a password and a second code from an authenticator app.',
    'Deactivating someone signs them out.',
  ],
  settings: [
    'These numbers are the shop limits. Orders, leads, and quotations read them.',
    'Data request days is how long a privacy request has before it is due.',
    'The quote discount percent is the line discount that waits for the owner. The usual value is 10%.',
    'Online checkout, when off, lets people browse and enquire. They cannot pay on the site.',
    'Google and share previews update on their own within 10 minutes of a price or product change.',
    'Two-step sign-in is set on each staff account, not on this page.',
  ],
  alerts: [
    'Sales, partners, and escalation are the inboxes that receive new-lead mail.',
    'A failed or held alert needs a look at the recipient address.',
    'Turning a recipient off stops mail to that address. It does not delete the history.',
  ],
  privacy: [
    'Access means send the person a copy of their data. Erasure means delete it. Correction means fix it.',
    'The due date comes from the shop data-request days, usually 30 days.',
    'More than 7 days left is on time. Inside 7 days is close. Past the date is overdue.',
    'Check who they are before you download or erase anything.',
  ],
  account: [
    'Staff sign-in needs the password and a second code from an authenticator app.',
    'The second code is the 6 digits in that app. Both steps are required.',
    'Customers do not use this page.',
  ],
};

function roleKey(role: string): 'owner' | 'marketing' | undefined {
  if (role === 'developer' || role === 'owner') return 'owner';
  if (role === 'marketing') return 'marketing';
  return undefined;
}

export function helpFor(key: string, role = ''): HelpCopy | undefined {
  const field = FIELDS[key];
  if (!field) return undefined;
  const extra = roleKey(role) ? field.roles?.[roleKey(role)!] : undefined;
  return {
    label: field.label,
    hint: extra?.hint ?? field.hint,
    info: extra?.info ?? field.info,
  };
}

export function pageHelp(pageKey: string): string[] {
  return PAGES[pageKey] ?? [];
}

export function helpFieldKeys(): string[] {
  return Object.keys(FIELDS);
}

export function helpPageKeys(): string[] {
  return Object.keys(PAGES);
}

export function helpTexts(): string[] {
  const texts: string[] = [...Object.values(COUPON_LIMIT_COPY)];
  for (const field of Object.values(FIELDS)) {
    if (field.hint) texts.push(field.hint);
    if (field.info) texts.push(field.info);
    for (const role of Object.values(field.roles ?? {})) {
      if (role.hint) texts.push(role.hint);
      if (role.info) texts.push(role.info);
    }
  }
  for (const bullets of Object.values(PAGES)) texts.push(...bullets);
  return texts;
}
