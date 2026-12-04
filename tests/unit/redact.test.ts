import { describe, expect, it } from 'vitest';
import { redact } from '@/features/record';
import {
  PLACEHOLDER,
  redactIdentifiers,
  redactNames,
  redactText,
} from '@/features/record/redact';

describe('redactIdentifiers: DNI', () => {
  it('redacts exactly 8 digits', () => {
    expect(redactIdentifiers('Mi DNI es 12345678 gracias')).toBe('Mi DNI es [DNI] gracias');
  });

  it('leaves 7 digits and runs longer than 8 alone', () => {
    expect(redactIdentifiers('1234567')).toBe('1234567');
    expect(redactIdentifiers('123456789')).toBe('123456789');
    expect(redactIdentifiers('1234567890')).toBe('1234567890');
  });

  it('redacts when in doubt: an amount that looks like a DNI', () => {
    expect(redactIdentifiers('12345678 soles')).toBe('[DNI] soles');
  });

  it('redacts an 8-digit number that starts with 9, since it is not a phone', () => {
    expect(redactIdentifiers('91234567')).toBe('[DNI]');
  });

  it('does not join digits split by spaces or hyphens into a DNI', () => {
    expect(redactIdentifiers('1234 5678')).toBe('1234 5678');
    expect(redactIdentifiers('1234-5678')).toBe('1234-5678');
  });

  it('known gap: a check digit after a hyphen is left behind', () => {
    expect(redactIdentifiers('12345678-9')).toBe('[DNI]-9');
  });
});

describe('redactIdentifiers: phone', () => {
  it('redacts 9 digits starting with 9, in the accepted shapes', () => {
    const shapes = [
      '912345678',
      '912 345 678',
      '912-345-678',
      '+51 912 345 678',
      '+51912345678',
      '51912345678',
      '51 912-345-678',
      '+ 51 912 345 678',
    ];
    for (const shape of shapes) {
      expect(redactIdentifiers(`Llama al ${shape} hoy`), shape).toBe('Llama al [TELÉFONO] hoy');
    }
  });

  it('leaves a 9-digit number that does not start with 9', () => {
    expect(redactIdentifiers('812345678')).toBe('812345678');
  });

  it('leaves a 10-digit number that starts with 9', () => {
    expect(redactIdentifiers('9123456789')).toBe('9123456789');
  });

  it('redacts several numbers in one text', () => {
    expect(redactIdentifiers('al 912 345 678 o al 987654321, DNI 12345678')).toBe(
      'al [TELÉFONO] o al [TELÉFONO], DNI [DNI]',
    );
  });

  it('redacts a phone as a phone, not as a DNI plus leftovers', () => {
    expect(redactIdentifiers('912345678')).toBe(PLACEHOLDER.phone);
  });
});

describe('redactIdentifiers: what must stay', () => {
  it('leaves dates, prices and plain text untouched', () => {
    const text = 'Entrega el 2025-12-20 por S/ 1,250.00, son 3 etapas y 15 días.';
    expect(redactIdentifiers(text)).toBe(text);
  });

  it('is idempotent', () => {
    const once = redactIdentifiers('DNI 12345678, cel +51 912 345 678');
    expect(redactIdentifiers(once)).toBe(once);
  });

  it('leaves no digit of a redacted number behind', () => {
    const out = redactIdentifiers('DNI 12345678, cel 912 345 678');
    expect(out).not.toMatch(/\d/);
  });

  it('known gap: numbers dictated in words are not redacted', () => {
    const text = 'mi celular es nueve uno dos tres cuatro cinco seis siete ocho';
    expect(redactIdentifiers(text)).toBe(text);
  });
});

describe('redactNames', () => {
  const names = ['Juan Pérez', 'María de los Ángeles Quispe'];

  it('redacts the full name, ignoring case and accents', () => {
    expect(redactNames('Trabaja con juan perez desde ayer', names)).toBe(
      'Trabaja con [NOMBRE] desde ayer',
    );
    expect(redactNames('JUAN PÉREZ', names)).toBe('[NOMBRE]');
  });

  it('uses one placeholder for a full name, not one per word', () => {
    expect(redactNames('Juan Pérez', names)).toBe('[NOMBRE]');
  });

  it('redacts the first name and the surname on their own', () => {
    expect(redactNames('Dice Juan que sí. Pérez llega mañana.', names)).toBe(
      'Dice [NOMBRE] que sí. [NOMBRE] llega mañana.',
    );
  });

  it('redacts every known name', () => {
    // "Maria Quispe" is not the full name, so each word gets its own placeholder.
    expect(redactNames('Juan y Maria Quispe', names)).toBe('[NOMBRE] y [NOMBRE] [NOMBRE]');
    expect(redactNames('María de los Ángeles Quispe', names)).toBe('[NOMBRE]');
  });

  it('does not redact name particles on their own', () => {
    expect(redactNames('Uno de los mejores del barrio', names)).toBe(
      'Uno de los mejores del barrio',
    );
  });

  it('matches whole words only', () => {
    expect(redactNames('banana, Anabel y Ana', ['Ana'])).toBe('banana, Anabel y [NOMBRE]');
  });

  it('matches text typed in decomposed Unicode', () => {
    expect(redactNames('Juan Pe\u0301rez', names)).toBe('[NOMBRE]');
  });

  it('treats ñ and n as the same letter', () => {
    expect(redactNames('Nino llegó', ['Niño'])).toBe('[NOMBRE] llegó');
  });

  it('returns the text unchanged with no names or only blank ones', () => {
    expect(redactNames('Juan Pérez', [])).toBe('Juan Pérez');
    expect(redactNames('Juan Pérez', ['', '   '])).toBe('Juan Pérez');
  });

  it('does not break on names with regex characters', () => {
    expect(() => redactNames('hola', ['A.B. (Jr.)', "O'Brien", '[x]*'])).not.toThrow();
    expect(redactNames("Hola O'Brien", ["O'Brien"])).toBe('Hola [NOMBRE]');
  });

  it('ignores names shorter than 3 letters when they appear alone', () => {
    expect(redactNames('Li llegó', ['Li Wei'])).toBe('Li llegó');
    expect(redactNames('Li Wei llegó', ['Li Wei'])).toBe('[NOMBRE] llegó');
  });

  it('known gap: names that are not in the list are not redacted', () => {
    expect(redactNames('Habla con Carlos', names)).toBe('Habla con Carlos');
  });
});

describe('redact (public entry point)', () => {
  const text = 'Juan Pérez, DNI 12345678, cel 912 345 678';

  it('with knownNames, redacts names, DNI and phone', () => {
    expect(redact(text, { knownNames: ['Juan Pérez'] })).toBe(
      '[NOMBRE], DNI [DNI], cel [TELÉFONO]',
    );
  });

  it('without options, redacts only DNI and phone', () => {
    expect(redact(text)).toBe('Juan Pérez, DNI [DNI], cel [TELÉFONO]');
  });

  it('with an empty options object or an empty list, leaves names alone', () => {
    expect(redact(text, {})).toBe('Juan Pérez, DNI [DNI], cel [TELÉFONO]');
    expect(redact(text, { knownNames: [] })).toBe('Juan Pérez, DNI [DNI], cel [TELÉFONO]');
  });

  it('gives the same result as redactText', () => {
    const options = { knownNames: ['Juan Pérez'] };
    expect(redact(text, options)).toBe(redactText(text, options));
    expect(redact(text)).toBe(redactText(text));
  });
});

describe('redactText', () => {
  it('redacts names and identifiers together', () => {
    const out = redactText('Juan Pérez, DNI 12345678, cel 912 345 678, pinta por S/ 1,250.00', {
      knownNames: ['Juan Pérez'],
    });
    expect(out).toBe('[NOMBRE], DNI [DNI], cel [TELÉFONO], pinta por S/ 1,250.00');
  });

  it('works without options', () => {
    expect(redactText('DNI 12345678')).toBe('DNI [DNI]');
  });

  it('does not scan identifier placeholders for names', () => {
    expect(redactText('Llama al 912345678', { knownNames: ['Teléfono'] })).toBe(
      'Llama al [TELÉFONO]',
    );
  });

  it('is idempotent', () => {
    const options = { knownNames: ['Juan Pérez'] };
    const once = redactText('Juan Pérez, DNI 12345678, cel 912345678', options);
    expect(redactText(once, options)).toBe(once);
  });
});
