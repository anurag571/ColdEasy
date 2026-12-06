export const PROOF_TOO_BIG = 'The proof must be a PDF, JPG, or PNG under 5 MB.';

const ALLOWED = new Set(['application/pdf', 'image/jpeg', 'image/png']);

export function PaymentProofInput({
  onFile,
  onReject,
}: {
  onFile: (file: File) => void;
  onReject: (message: string) => void;
}) {
  return (
    <input
      className="text-sm"
      type="file"
      accept="application/pdf,image/jpeg,image/png"
      aria-label="Payment proof"
      onChange={(event) => {
        const file = event.target.files?.[0];
        if (!file) return;
        if (file.size > 5_242_880 || !ALLOWED.has(file.type)) {
          onReject(PROOF_TOO_BIG);
          event.target.value = '';
          return;
        }
        onFile(file);
      }}
    />
  );
}
