// SAT domains and skills as named in the College Board SAT Suite Question Bank.
export type Section = 'RW' | 'MATH';
export type Tier = 'Easy' | 'Medium' | 'Hard';
export const TIERS: Tier[] = ['Easy', 'Medium', 'Hard'];

export type DomainId =
  | 'information-and-ideas'
  | 'craft-and-structure'
  | 'expression-of-ideas'
  | 'standard-english-conventions'
  | 'algebra'
  | 'advanced-math'
  | 'problem-solving-and-data-analysis'
  | 'geometry-and-trigonometry';

export interface Domain {
  id: DomainId;
  name: string;
  /** Short label for tight spaces (parent view bars). */
  shortName: string;
  /** One line under the domain name on Home, summarising the bank's skills in this domain. */
  blurb: string;
  section: Section;
  skills: string[];
  /** Starting rotation weight before Leyla has any results; higher = more sessions. */
  priorWeight: number;
}

// Prior weights reflect her PSAT (Nov 2026): Algebra and Expression of Ideas weakest.
export const DOMAINS: Domain[] = [
  {
    id: 'information-and-ideas', name: 'Information and Ideas', shortName: 'Information & Ideas', blurb: 'Central ideas, evidence and inferences', section: 'RW', priorWeight: 0.8,
    skills: ['Central Ideas and Details', 'Command of Evidence', 'Inferences'],
  },
  {
    id: 'craft-and-structure', name: 'Craft and Structure', shortName: 'Craft & Structure', blurb: 'Words in context, text structure and cross-text connections', section: 'RW', priorWeight: 0.8,
    skills: ['Words in Context', 'Text Structure and Purpose', 'Cross-Text Connections'],
  },
  {
    id: 'expression-of-ideas', name: 'Expression of Ideas', shortName: 'Expression of Ideas', blurb: 'Rhetorical synthesis and transitions', section: 'RW', priorWeight: 1.6,
    skills: ['Rhetorical Synthesis', 'Transitions'],
  },
  {
    id: 'standard-english-conventions', name: 'Standard English Conventions', shortName: 'Standard English', blurb: 'Sentence boundaries, form, structure and sense', section: 'RW', priorWeight: 1.0,
    skills: ['Boundaries', 'Form, Structure, and Sense'],
  },
  {
    id: 'algebra', name: 'Algebra', shortName: 'Algebra', blurb: 'Linear equations, systems and linear functions', section: 'MATH', priorWeight: 1.6,
    skills: [
      'Linear equations in one variable',
      'Linear functions',
      'Linear equations in two variables',
      'Systems of two linear equations in two variables',
      'Linear inequalities in one or two variables',
    ],
  },
  {
    id: 'advanced-math', name: 'Advanced Math', shortName: 'Advanced Math', blurb: 'Nonlinear functions, equations and equivalent expressions', section: 'MATH', priorWeight: 1.0,
    skills: [
      'Nonlinear functions',
      'Nonlinear equations in one variable and systems of equations in two variables',
      'Equivalent expressions',
    ],
  },
  {
    id: 'problem-solving-and-data-analysis', name: 'Problem-Solving and Data Analysis', shortName: 'Problem-Solving & Data', blurb: 'Ratios, percentages, data and probability', section: 'MATH', priorWeight: 0.8,
    skills: [
      'Ratios, rates, proportional relationships, and units',
      'Percentages',
      'One-variable data: Distributions and measures of center and spread',
      'Two-variable data: Models and scatterplots',
      'Probability and conditional probability',
      'Inference from sample statistics and margin of error',
      'Evaluating statistical claims: Observational studies and experiments',
    ],
  },
  {
    id: 'geometry-and-trigonometry', name: 'Geometry and Trigonometry', shortName: 'Geometry & Trig', blurb: 'Area, volume, triangles, trigonometry and circles', section: 'MATH', priorWeight: 0.7,
    skills: ['Area and volume', 'Lines, angles, and triangles', 'Right triangles and trigonometry', 'Circles'],
  },
];

export const domainById = (id: DomainId): Domain => {
  const d = DOMAINS.find((x) => x.id === id);
  if (!d) throw new Error(`Unknown domain ${id}`);
  return d;
};

/** How the app names a section to Leyla. */
export const sectionLabel = (s: Section): string => (s === 'RW' ? 'Reading & Writing' : 'Math');

export const otherSection = (s: Section): Section => (s === 'RW' ? 'MATH' : 'RW');
