import { useState } from 'react';
import BigButton from './BigButton';

interface FingerprintButtonProps {
  /**
   * Runs the WebAuthn ceremony. The caller supplies a challenge that embeds the
   * record hash, which is what binds the signature to this exact content.
   */
  onConfirm: () => Promise<void>;
  label?: string;
  unavailableHint?: string;
  available?: boolean;
}

/**
 * Confirms an agreement with the device fingerprint.
 *
 * What this proves: the same person-and-device that registered the passkey
 * approved this exact record. What it does not prove: who that person is
 * according to their DNI. That is established once, at sign-up.
 * See .kiro/specs/fingerprint-confirmation/.
 */
export default function FingerprintButton({
  onConfirm,
  label = 'Confirmar con mi huella',
  unavailableHint = 'Tu teléfono no tiene huella configurada. Puedes confirmar por otro medio.',
  available = true,
}: FingerprintButtonProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
    } catch {
      // The raw WebAuthn error is logged by the api layer, never shown: it is
      // unreadable for this audience and can leak implementation detail.
      setError('No se pudo confirmar. Intenta de nuevo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <BigButton
        onClick={run}
        loading={busy}
        disabled={!available}
        hint={available ? 'Tu huella no sale de tu teléfono' : unavailableHint}
      >
        {label}
      </BigButton>
      {error ? (
        <p role="alert" className="text-base text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}