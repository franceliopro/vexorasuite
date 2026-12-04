import { BRAND_SLOTS, brandSlotForPath, logoForSection } from './brand-slots';

describe('posições fixas da marca', () => {
  it('reconhece logo claro, logo escuro e elementos pelo caminho', () => {
    expect(brandSlotForPath('Marca/logo-claro.png')).toBe('logoLight');
    expect(brandSlotForPath('Marca/logo-escuro.svg')).toBe('logoDark');
    expect(brandSlotForPath('Marca/elementos/textura-1.webp')).toBe('visualElements');
    expect(brandSlotForPath('\\Marca\\elementos\\foto.jpg')).toBe('visualElements');
  });

  it('não confunde arquivos fora da pasta Marca nem nomes parecidos', () => {
    expect(brandSlotForPath('Sites/logo-claro.png')).toBeNull();
    expect(brandSlotForPath('Marca/logo-claro-antigo.png')).toBeNull();
    expect(brandSlotForPath('Marca/outros/logo-claro.png')).toBeNull();
  });

  it('usa o logo do fundo correto e nunca o claro sobre fundo escuro', () => {
    const both = { logoLight: 'claro.png', logoDark: 'escuro.png' };
    expect(logoForSection('light', both)).toBe('claro.png');
    expect(logoForSection('dark', both)).toBe('escuro.png');
    expect(logoForSection('dark', { logoLight: 'claro.png' })).toBeNull();
    expect(logoForSection('light', { logoDark: 'escuro.png' })).toBeNull();
  });

  it('mantém os caminhos publicados exatamente como a IA espera', () => {
    expect(BRAND_SLOTS.logoLight.path).toBe('Marca/logo-claro');
    expect(BRAND_SLOTS.logoDark.path).toBe('Marca/logo-escuro');
    expect(BRAND_SLOTS.visualElements.path).toBe('Marca/elementos');
  });
});
