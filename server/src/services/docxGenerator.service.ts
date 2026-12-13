import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  Packer,
  Paragraph,
  TabStopPosition,
  TabStopType,
  TextRun,
} from 'docx';
import { StructuredResume } from '../schemas/tailoredResume.schema';

// A4 size in twips (1 inch = 1440 twips; A4 = 210mm x 297mm)
const A4_WIDTH_TWIPS = 11906;
const A4_HEIGHT_TWIPS = 16838;
const MARGIN_TWIPS = 720; // 0.5 inch = 720 twips

export class DocxGeneratorService {
  /**
   * Generates an editable, single-column, A4, ATS-friendly DOCX buffer with
   * clickable hyperlinks, standard headings, and zero ATSense branding.
   */
  async generateDocxBuffer(resume: StructuredResume): Promise<Buffer> {
    const children: Paragraph[] = [];

    // ── Header: Candidate Name ───────────────────────────────────────────────
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 60 },
        children: [
          new TextRun({
            text: resume.contact.name,
            bold: true,
            size: 32, // 16pt
            font: 'Calibri',
            color: '0F172A',
          }),
        ],
      })
    );

    // Contact line 1: phone & location
    const plainContacts = [resume.contact.phone, resume.contact.location].filter(Boolean);
    if (plainContacts.length > 0) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 40 },
          children: [
            new TextRun({
              text: plainContacts.join('  |  '),
              size: 19,
              font: 'Calibri',
              color: '374151',
            }),
          ],
        })
      );
    }

    // Contact line 2: clickable hyperlinks
    const contactLinks: Array<{ label: string; url: string }> = [];
    if (resume.contact.email) {
      contactLinks.push({
        label: resume.contact.email,
        url: `mailto:${resume.contact.email}`,
      });
    }
    if (resume.contact.linkedin) {
      contactLinks.push({
        label: resume.contact.linkedin.replace(/^https?:\/\/(www\.)?/i, ''),
        url: this.ensureProtocol(resume.contact.linkedin),
      });
    }
    if (resume.contact.github) {
      contactLinks.push({
        label: resume.contact.github.replace(/^https?:\/\/(www\.)?/i, ''),
        url: this.ensureProtocol(resume.contact.github),
      });
    }
    if (resume.contact.portfolio) {
      contactLinks.push({
        label: resume.contact.portfolio.replace(/^https?:\/\/(www\.)?/i, ''),
        url: this.ensureProtocol(resume.contact.portfolio),
      });
    }

    if (contactLinks.length > 0) {
      const linkRuns: Array<TextRun | ExternalHyperlink> = [];
      contactLinks.forEach((item, idx) => {
        linkRuns.push(
          new ExternalHyperlink({
            link: item.url,
            children: [
              new TextRun({
                text: item.label,
                style: 'Hyperlink',
                size: 19,
                font: 'Calibri',
                color: '1D4ED8',
                underline: {},
              }),
            ],
          })
        );
        if (idx < contactLinks.length - 1) {
          linkRuns.push(
            new TextRun({
              text: '  |  ',
              size: 19,
              font: 'Calibri',
              color: '6B7280',
            })
          );
        }
      });

      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 120 },
          children: linkRuns,
        })
      );
    }

    // ── Professional Summary ─────────────────────────────────────────────────
    if (resume.summary.text.trim()) {
      children.push(this.sectionHeading('PROFESSIONAL SUMMARY'));
      children.push(
        new Paragraph({
          spacing: { after: 100 },
          children: [
            new TextRun({
              text: resume.summary.text.trim(),
              size: 20, // 10pt
              font: 'Calibri',
              color: '1F2937',
            }),
          ],
        })
      );
    }

    // ── Technical Skills ─────────────────────────────────────────────────────
    if (resume.skills.categories.length > 0 || resume.skills.rawText.trim()) {
      children.push(this.sectionHeading('TECHNICAL SKILLS'));
      if (resume.skills.categories.length > 0) {
        for (const cat of resume.skills.categories) {
          children.push(
            new Paragraph({
              spacing: { after: 40 },
              children: [
                new TextRun({
                  text: `${cat.label}: `,
                  bold: true,
                  size: 20,
                  font: 'Calibri',
                  color: '111827',
                }),
                new TextRun({
                  text: cat.items.join(', '),
                  size: 20,
                  font: 'Calibri',
                  color: '1F2937',
                }),
              ],
            })
          );
        }
      } else {
        children.push(
          new Paragraph({
            spacing: { after: 60 },
            children: [
              new TextRun({
                text: resume.skills.rawText.trim(),
                size: 20,
                font: 'Calibri',
                color: '1F2937',
              }),
            ],
          })
        );
      }
    }

    // ── Experience ───────────────────────────────────────────────────────────
    if (resume.experience.length > 0) {
      children.push(this.sectionHeading('EXPERIENCE'));
      for (const exp of resume.experience) {
        const titleLeft = [exp.title, exp.company].filter(Boolean).join(' — ');
        const metaRight = [exp.location, exp.dates].filter(Boolean).join(' | ');

        children.push(
          new Paragraph({
            spacing: { before: 80, after: 40 },
            keepNext: true,
            tabStops: [{ type: TabStopType.RIGHT, position: TabStopPosition.MAX }],
            children: [
              new TextRun({
                text: titleLeft,
                bold: true,
                size: 21,
                font: 'Calibri',
                color: '111827',
              }),
              ...(metaRight
                ? [
                    new TextRun({
                      text: `\t${metaRight}`,
                      size: 19,
                      font: 'Calibri',
                      color: '4B5563',
                    }),
                  ]
                : []),
            ],
          })
        );

        for (const bullet of exp.bullets) {
          children.push(this.bulletParagraph(bullet.text));
        }
      }
    }

    // ── Projects ─────────────────────────────────────────────────────────────
    if (resume.projects.length > 0) {
      children.push(this.sectionHeading('PROJECTS'));
      for (const proj of resume.projects) {
        const leftText = proj.techStack ? `${proj.name} | ${proj.techStack}` : proj.name;
        const headerChildren: Array<TextRun | ExternalHyperlink> = [
          new TextRun({
            text: leftText,
            bold: true,
            size: 21,
            font: 'Calibri',
            color: '111827',
          }),
        ];

        if (proj.url) {
          headerChildren.push(new TextRun({ text: '\t', size: 19, font: 'Calibri' }));
          headerChildren.push(
            new ExternalHyperlink({
              link: this.ensureProtocol(proj.url),
              children: [
                new TextRun({
                  text: proj.url.replace(/^https?:\/\/(www\.)?/i, ''),
                  style: 'Hyperlink',
                  size: 18,
                  font: 'Calibri',
                  color: '1D4ED8',
                  underline: {},
                }),
              ],
            })
          );
        } else if (proj.dates) {
          headerChildren.push(
            new TextRun({
              text: `\t${proj.dates}`,
              size: 19,
              font: 'Calibri',
              color: '4B5563',
            })
          );
        }

        children.push(
          new Paragraph({
            spacing: { before: 80, after: 40 },
            keepNext: true,
            tabStops: [{ type: TabStopType.RIGHT, position: TabStopPosition.MAX }],
            children: headerChildren,
          })
        );

        for (const bullet of proj.bullets) {
          children.push(this.bulletParagraph(bullet.text));
        }
      }
    }

    // ── Education ────────────────────────────────────────────────────────────
    if (resume.education.length > 0) {
      children.push(this.sectionHeading('EDUCATION'));
      for (const edu of resume.education) {
        children.push(
          new Paragraph({
            spacing: { before: 60, after: 20 },
            keepNext: true,
            tabStops: [{ type: TabStopType.RIGHT, position: TabStopPosition.MAX }],
            children: [
              new TextRun({
                text: edu.institution || edu.degree,
                bold: true,
                size: 20,
                font: 'Calibri',
                color: '111827',
              }),
              ...(edu.dates
                ? [
                    new TextRun({
                      text: `\t${edu.dates}`,
                      size: 19,
                      font: 'Calibri',
                      color: '4B5563',
                    }),
                  ]
                : []),
            ],
          })
        );

        const details = [
          edu.institution && edu.degree ? edu.degree : '',
          edu.gpaOrPercentage,
          edu.details,
        ]
          .filter(Boolean)
          .join('  |  ');

        if (details) {
          children.push(
            new Paragraph({
              spacing: { after: 60 },
              children: [
                new TextRun({
                  text: details,
                  size: 20,
                  font: 'Calibri',
                  color: '374151',
                }),
              ],
            })
          );
        }
      }
    }

    // ── Certifications ───────────────────────────────────────────────────────
    if (resume.certifications.length > 0) {
      children.push(this.sectionHeading('CERTIFICATIONS'));
      for (const cert of resume.certifications) {
        children.push(this.bulletParagraph(cert.text));
      }
    }

    // ── Achievements & Awards ────────────────────────────────────────────────
    if (resume.awards.length > 0) {
      children.push(this.sectionHeading('ACHIEVEMENTS & AWARDS'));
      for (const award of resume.awards) {
        children.push(this.bulletParagraph(award.text));
      }
    }

    // ── Other Preserved Sections ─────────────────────────────────────────────
    for (const other of resume.otherSections || []) {
      if (other.items.length > 0) {
        children.push(this.sectionHeading(other.title.toUpperCase()));
        for (const item of other.items) {
          children.push(this.bulletParagraph(item));
        }
      }
    }

    const doc = new Document({
      sections: [
        {
          properties: {
            page: {
              size: {
                width: A4_WIDTH_TWIPS,
                height: A4_HEIGHT_TWIPS,
              },
              margin: {
                top: MARGIN_TWIPS,
                bottom: MARGIN_TWIPS,
                left: MARGIN_TWIPS,
                right: MARGIN_TWIPS,
              },
            },
          },
          children,
        },
      ],
    });

    return Packer.toBuffer(doc);
  }

  private sectionHeading(title: string): Paragraph {
    return new Paragraph({
      spacing: { before: 140, after: 60 },
      keepNext: true,
      border: {
        bottom: {
          color: '374151',
          space: 2,
          style: BorderStyle.SINGLE,
          size: 6,
        },
      },
      children: [
        new TextRun({
          text: title,
          bold: true,
          size: 21, // 10.5pt
          font: 'Calibri',
          color: '111827',
        }),
      ],
    });
  }

  private bulletParagraph(text: string): Paragraph {
    return new Paragraph({
      bullet: { level: 0 },
      spacing: { after: 40 },
      children: [
        new TextRun({
          text,
          size: 20, // 10pt
          font: 'Calibri',
          color: '1F2937',
        }),
      ],
    });
  }

  private ensureProtocol(url: string): string {
    if (/^(https?:\/\/|mailto:)/i.test(url)) return url;
    return `https://${url}`;
  }
}
