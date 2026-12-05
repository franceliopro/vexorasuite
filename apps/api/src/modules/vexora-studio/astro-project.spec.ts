import { buildAstroProject, zipAstroProject } from './astro-project';

const brand = { primaryColor: '#123456', accentColor: '#ABCDEF', headingFontFamily: 'Poppins', bodyFontFamily: 'Inter', logoLight: '/l-claro.png', logoDark: '/l-escuro.png' };
const pages = [
  { slug: '', title: 'Início', subtitle: 'Bem-vindo', body: 'Texto inicial.', cta: 'Agendar' },
  { slug: 'servicos', title: 'Serviços', subtitle: '', body: 'Lista de serviços.', cta: 'Ver' },
];

describe('gerador de projeto Astro', () => {
  it('cria a estrutura mínima de um projeto Astro com páginas e componentes', () => {
    const { files } = buildAstroProject({ siteName: 'Clínica Exemplo', mode: 'astro', brand, pages });
    expect(files['package.json']).toBeDefined();
    expect(files['astro.config.mjs']).toBeDefined();
    expect(files['src/pages/index.astro']).toBeDefined();
    expect(files['src/pages/servicos.astro']).toBeDefined();
    expect(files['src/components/Header.astro']).toBeDefined();
    expect(files['src/layouts/Base.astro']).toBeDefined();
    expect(JSON.parse(files['package.json']!).dependencies.astro).toBeDefined();
  });

  it('aplica as cores e fontes da marca no CSS', () => {
    const { files } = buildAstroProject({ siteName: 'X', mode: 'astro', brand, pages });
    const css = files['src/styles/global.css']!;
    expect(css).toContain('--primary:#123456');
    expect(css).toContain('--accent:#ABCDEF');
    expect(css).toContain('Poppins');
  });

  it('usa logo claro e escuro no Header e mantém o nome da marca', () => {
    const { files } = buildAstroProject({ siteName: 'Clínica Exemplo', mode: 'astro', brand, pages });
    const header = files['src/components/Header.astro']!;
    expect(header).toContain('/l-claro.png');
    expect(header).toContain('/l-escuro.png');
    expect(header).toContain('Clínica Exemplo');
  });

  it('gera HTML estático quando o modo é static', () => {
    const { files } = buildAstroProject({ siteName: 'X', mode: 'static', brand, pages });
    expect(files['index.html']).toBeDefined();
    expect(files['styles.css']).toBeDefined();
    expect(files['package.json']).toBeUndefined();
  });

  it('empacota o projeto em um zip válido', () => {
    const { files } = buildAstroProject({ siteName: 'Clínica Exemplo', mode: 'astro', brand, pages });
    const zip = zipAstroProject({ files });
    expect(zip.subarray(0, 2).toString()).toBe('PK');
    expect(zip.length).toBeGreaterThan(200);
  });
});