import { StructuredResume } from '../../types';

interface TailoredResumePreviewProps {
  resume: StructuredResume;
}

const ensureProtocol = (url: string): string => {
  if (!url) return '';
  if (/^(https?:\/\/|mailto:)/i.test(url)) return url;
  return `https://${url}`;
};

const stripProtocol = (url: string): string =>
  url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');

const TailoredResumePreview = ({ resume }: TailoredResumePreviewProps) => {
  const { contact, summary, skills, experience, projects, education, certifications, awards, otherSections } = resume;

  const plainContacts = [contact.phone, contact.location].filter(Boolean);
  const linkItems: Array<{ label: string; href: string }> = [];
  if (contact.email) linkItems.push({ label: contact.email, href: `mailto:${contact.email}` });
  if (contact.linkedin) linkItems.push({ label: stripProtocol(contact.linkedin), href: ensureProtocol(contact.linkedin) });
  if (contact.github) linkItems.push({ label: stripProtocol(contact.github), href: ensureProtocol(contact.github) });
  if (contact.portfolio) linkItems.push({ label: stripProtocol(contact.portfolio), href: ensureProtocol(contact.portfolio) });

  return (
    <div
      style={{
        overflowX: 'auto',
        padding: '1rem 0.5rem',
        background: 'rgba(255,255,255,0.02)',
        borderRadius: 'var(--at-radius-md)',
        border: '1px solid var(--at-border-subtle)',
      }}
    >
      {/* A4 Page Sheet (210mm / ~794px width, single-column, clean ATS formatting) */}
      <article
        aria-label="Tailored resume A4 preview"
        style={{
          width: '100%',
          maxWidth: '794px',
          minHeight: '1123px',
          margin: '0 auto',
          background: '#ffffff',
          color: '#111827',
          padding: '44px 48px',
          boxShadow: '0 18px 50px rgba(0, 0, 0, 0.45)',
          borderRadius: '4px',
          fontFamily: "'Inter', 'Calibri', 'Segoe UI', Arial, sans-serif",
          fontSize: '13px',
          lineHeight: 1.48,
        }}
      >
        {/* Header */}
        <header style={{ textAlign: 'center', marginBottom: '14px' }}>
          <h2
            style={{
              margin: '0 0 4px',
              fontSize: '22px',
              fontWeight: 800,
              color: '#0f172a',
              letterSpacing: '-0.01em',
            }}
          >
            {contact.name}
          </h2>

          {plainContacts.length > 0 && (
            <div style={{ fontSize: '11.5px', color: '#374151', marginBottom: '2px' }}>
              {plainContacts.join('  |  ')}
            </div>
          )}

          {linkItems.length > 0 && (
            <div style={{ fontSize: '11.5px', color: '#1d4ed8', display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: '0.45rem' }}>
              {linkItems.map((item, idx) => (
                <span key={`${item.href}-${idx}`}>
                  <a
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: '#1d4ed8', textDecoration: 'underline' }}
                  >
                    {item.label}
                  </a>
                  {idx < linkItems.length - 1 && <span style={{ color: '#9ca3af', marginLeft: '0.45rem' }}>|</span>}
                </span>
              ))}
            </div>
          )}
        </header>

        {/* Professional Summary */}
        {summary.text.trim() && (
          <section style={{ marginBottom: '13px' }}>
            <SectionHeading title="Professional Summary" />
            <p style={{ margin: 0, color: '#1f2937', fontSize: '12.5px', lineHeight: 1.5 }}>
              {summary.text}
            </p>
          </section>
        )}

        {/* Technical Skills (Immutable) */}
        {(skills.categories.length > 0 || skills.rawText.trim()) && (
          <section style={{ marginBottom: '13px' }}>
            <SectionHeading title="Technical Skills" />
            {skills.categories.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                {skills.categories.map((cat, idx) => (
                  <div key={`${cat.label}-${idx}`} style={{ fontSize: '12.5px', color: '#1f2937' }}>
                    <strong style={{ color: '#111827' }}>{cat.label}: </strong>
                    <span>{cat.items.join(', ')}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p style={{ margin: 0, fontSize: '12.5px', color: '#1f2937' }}>{skills.rawText}</p>
            )}
          </section>
        )}

        {/* Experience */}
        {experience.length > 0 && (
          <section style={{ marginBottom: '13px' }}>
            <SectionHeading title="Experience" />
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {experience.map(exp => (
                <div key={exp.id}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '1rem', flexWrap: 'wrap' }}>
                    <div style={{ fontWeight: 700, fontSize: '13px', color: '#111827' }}>
                      {[exp.title, exp.company].filter(Boolean).join(' — ')}
                    </div>
                    <div style={{ fontSize: '11.5px', color: '#4b5563', fontWeight: 500 }}>
                      {[exp.location, exp.dates].filter(Boolean).join(' | ')}
                    </div>
                  </div>
                  <ul style={{ margin: '4px 0 0', paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '3px' }}>
                    {exp.bullets.map(b => (
                      <li key={b.id} style={{ fontSize: '12.5px', color: '#1f2937', lineHeight: 1.48 }}>
                        {b.text}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Projects */}
        {projects.length > 0 && (
          <section style={{ marginBottom: '13px' }}>
            <SectionHeading title="Projects" />
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {projects.map(proj => (
                <div key={proj.id}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '1rem', flexWrap: 'wrap' }}>
                    <div style={{ fontWeight: 700, fontSize: '13px', color: '#111827' }}>
                      {proj.name}
                      {proj.techStack && (
                        <span style={{ fontWeight: 500, color: '#374151' }}> | {proj.techStack}</span>
                      )}
                    </div>
                    {proj.url ? (
                      <a
                        href={ensureProtocol(proj.url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ fontSize: '11.5px', color: '#1d4ed8', textDecoration: 'underline' }}
                      >
                        {stripProtocol(proj.url)}
                      </a>
                    ) : proj.dates ? (
                      <span style={{ fontSize: '11.5px', color: '#4b5563' }}>{proj.dates}</span>
                    ) : null}
                  </div>
                  <ul style={{ margin: '4px 0 0', paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '3px' }}>
                    {proj.bullets.map(b => (
                      <li key={b.id} style={{ fontSize: '12.5px', color: '#1f2937', lineHeight: 1.48 }}>
                        {b.text}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Education */}
        {education.length > 0 && (
          <section style={{ marginBottom: '13px' }}>
            <SectionHeading title="Education" />
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {education.map(edu => (
                <div key={edu.id}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '1rem', flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: '12.8px', color: '#111827' }}>
                      {edu.institution || edu.degree}
                    </strong>
                    {edu.dates && (
                      <span style={{ fontSize: '11.5px', color: '#4b5563' }}>{edu.dates}</span>
                    )}
                  </div>
                  {(edu.institution && edu.degree) || edu.gpaOrPercentage || edu.details ? (
                    <div style={{ fontSize: '12.3px', color: '#374151' }}>
                      {[edu.institution && edu.degree ? edu.degree : '', edu.gpaOrPercentage, edu.details]
                        .filter(Boolean)
                        .join('  |  ')}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Certifications */}
        {certifications.length > 0 && (
          <section style={{ marginBottom: '13px' }}>
            <SectionHeading title="Certifications" />
            <ul style={{ margin: '4px 0 0', paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '3px' }}>
              {certifications.map(cert => (
                <li key={cert.id} style={{ fontSize: '12.5px', color: '#1f2937' }}>{cert.text}</li>
              ))}
            </ul>
          </section>
        )}

        {/* Achievements & Awards */}
        {awards.length > 0 && (
          <section style={{ marginBottom: '13px' }}>
            <SectionHeading title="Achievements & Awards" />
            <ul style={{ margin: '4px 0 0', paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '3px' }}>
              {awards.map(award => (
                <li key={award.id} style={{ fontSize: '12.5px', color: '#1f2937' }}>{award.text}</li>
              ))}
            </ul>
          </section>
        )}

        {/* Other Preserved Sections */}
        {(otherSections || []).map(sec => (
          sec.items.length > 0 ? (
            <section key={sec.id} style={{ marginBottom: '13px' }}>
              <SectionHeading title={sec.title} />
              <ul style={{ margin: '4px 0 0', paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '3px' }}>
                {sec.items.map((item, idx) => (
                  <li key={`${sec.id}-${idx}`} style={{ fontSize: '12.5px', color: '#1f2937' }}>{item}</li>
                ))}
              </ul>
            </section>
          ) : null
        ))}
      </article>
    </div>
  );
};

const SectionHeading = ({ title }: { title: string }) => (
  <h3
    style={{
      margin: '0 0 6px',
      paddingBottom: '3px',
      borderBottom: '1.25px solid #374151',
      fontSize: '12px',
      fontWeight: 800,
      letterSpacing: '0.06em',
      textTransform: 'uppercase',
      color: '#111827',
    }}
  >
    {title}
  </h3>
);

export default TailoredResumePreview;
