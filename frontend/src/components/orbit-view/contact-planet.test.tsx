import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ContactPlanet } from '@/components/orbit-view/contact-planet';

function makeContact(healthScore: number) {
  return {
    id: `contact-${healthScore}`,
    fullName: 'Alex Rivera',
    healthScore,
    intimacyLevel: 5,
    relationType: 'FRIEND' as const,
  };
}

describe('ContactPlanet health band styling', () => {
  it.each([
    {
      label: 'critical (<40)',
      healthScore: 20,
      expectedBorder: 'border-toxic-rose',
      expectedTooltip: 'text-toxic-rose',
      expectedShadow: true,
      expectedPulseRing: true,
    },
    {
      label: 'critical upper boundary (39)',
      healthScore: 39,
      expectedBorder: 'border-toxic-rose',
      expectedTooltip: 'text-toxic-rose',
      expectedShadow: true,
      expectedPulseRing: true,
    },
    {
      label: 'needs attention lower boundary (40)',
      healthScore: 40,
      expectedBorder: 'border-solar-amber/50',
      expectedTooltip: 'text-solar-amber',
      expectedShadow: false,
      expectedPulseRing: false,
    },
    {
      label: 'needs attention (40-69)',
      healthScore: 55,
      expectedBorder: 'border-solar-amber/50',
      expectedTooltip: 'text-solar-amber',
      expectedShadow: false,
      expectedPulseRing: false,
    },
    {
      label: 'needs attention upper boundary (69)',
      healthScore: 69,
      expectedBorder: 'border-solar-amber/50',
      expectedTooltip: 'text-solar-amber',
      expectedShadow: false,
      expectedPulseRing: false,
    },
    {
      label: 'healthy lower boundary (70)',
      healthScore: 70,
      expectedBorder: 'border-cyber-emerald/50',
      expectedTooltip: 'text-cyber-emerald',
      expectedShadow: false,
      expectedPulseRing: false,
    },
    {
      label: 'healthy (>=70)',
      healthScore: 85,
      expectedBorder: 'border-cyber-emerald/50',
      expectedTooltip: 'text-cyber-emerald',
      expectedShadow: false,
      expectedPulseRing: false,
    },
  ])(
    'renders matching ring and tooltip colors for $label',
    ({ healthScore, expectedBorder, expectedTooltip, expectedShadow, expectedPulseRing }) => {
      const { container } = render(
        <ContactPlanet contact={makeContact(healthScore)} index={0} totalContacts={1} />,
      );

      const planetBody = screen.getByText('A').parentElement;
      expect(planetBody).not.toBeNull();
      expect(planetBody).toHaveClass(expectedBorder);
      expect(planetBody).not.toHaveClass('border-moon-dust/30');

      const otherBorders = ['border-toxic-rose', 'border-solar-amber/50', 'border-cyber-emerald/50'].filter(
        (cls) => cls !== expectedBorder,
      );
      for (const cls of otherBorders) {
        expect(planetBody).not.toHaveClass(cls);
      }

      if (expectedShadow) {
        expect(planetBody).toHaveClass('shadow-neon-rose');
      } else {
        expect(planetBody).not.toHaveClass('shadow-neon-rose');
      }

      expect(screen.getByText(`${healthScore}%`)).toHaveClass(expectedTooltip);

      const pulseRing = container.querySelector('div.border.border-toxic-rose');
      if (expectedPulseRing) {
        expect(pulseRing).toBeInTheDocument();
      } else {
        expect(pulseRing).not.toBeInTheDocument();
      }
    },
  );
});
