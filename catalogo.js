// Catálogo fictício da loja demonstrativa "TecnoPonto — Eletrônicos".
// TODOS os produtos, preços e estoques são fictícios, só para demonstrar o fluxo.
// O agente (Pontus) responde APENAS a partir deste catálogo — nunca de outra loja.
window.PONTUS_CATALOGO = [
  { id: "P01", nome: "Fone sem fio Pulse Air", categoria: "Áudio", preco: 249.90, estoque: 14, desc: "Bluetooth 5.3, cancelamento de ruído, até 30h de bateria." },
  { id: "P02", nome: "Fone com fio Studio Bass", categoria: "Áudio", preco: 129.90, estoque: 22, desc: "Driver 40mm, graves reforçados, microfone embutido." },
  { id: "P03", nome: "Caixa de som Boom Mini", categoria: "Áudio", preco: 199.90, estoque: 9, desc: "Portátil, resistente a respingos, até 12h de bateria." },
  { id: "P04", nome: "Notebook Air 14” (8GB / 256GB)", categoria: "Computadores", preco: 3499.00, estoque: 5, desc: "Tela 14 polegadas Full HD, SSD 256GB, ideal para trabalho e estudo." },
  { id: "P05", nome: "Notebook Pro 15” (16GB / 512GB)", categoria: "Computadores", preco: 5299.00, estoque: 3, desc: "Processador rápido, 16GB de RAM, SSD 512GB." },
  { id: "P06", nome: "Tablet Tab Lite 10”", categoria: "Computadores", preco: 1199.00, estoque: 8, desc: "Tela 10 polegadas, 64GB, Wi-Fi, bateria para o dia todo." },
  { id: "P07", nome: "Smartphone Nexo X (128GB)", categoria: "Celulares", preco: 1899.00, estoque: 11, desc: "Tela 6,5 polegadas, câmera dupla, bateria de 5000mAh." },
  { id: "P08", nome: "Smartphone Nexo Pro (256GB)", categoria: "Celulares", preco: 2799.00, estoque: 6, desc: "Tela AMOLED, câmera 64MP, carregamento rápido." },
  { id: "P09", nome: "Smartphone Essencial (64GB)", categoria: "Celulares", preco: 899.00, estoque: 17, desc: "Simples e confiável para o dia a dia." },
  { id: "P10", nome: "Smartwatch Fit Pulse", categoria: "Vestíveis", preco: 399.90, estoque: 13, desc: "Monitor de batimentos, passos e sono, tela AMOLED." },
  { id: "P11", nome: "Smartwatch Sport GPS", categoria: "Vestíveis", preco: 649.90, estoque: 7, desc: "GPS, resistente à água, modos de treino." },
  { id: "P12", nome: "Teclado mecânico RGB", categoria: "Acessórios", preco: 299.90, estoque: 10, desc: "Switches mecânicos, iluminação RGB, ABNT2." },
  { id: "P13", nome: "Mouse sem fio Silent", categoria: "Acessórios", preco: 89.90, estoque: 30, desc: "Silencioso, 1600 DPI, pilha inclusa." },
  { id: "P14", nome: "Monitor 24” Full HD", categoria: "Computadores", preco: 799.00, estoque: 6, desc: "Painel IPS, 75Hz, HDMI e VGA." },
  { id: "P15", nome: "Carregador turbo 25W USB-C", categoria: "Acessórios", preco: 69.90, estoque: 40, desc: "Carregamento rápido USB-C, bivolt." },
  { id: "P16", nome: "Power bank 10000mAh", categoria: "Acessórios", preco: 119.90, estoque: 19, desc: "Duas saídas USB, carga rápida." },
  { id: "P17", nome: "Webcam Full HD com microfone", categoria: "Acessórios", preco: 179.90, estoque: 12, desc: "1080p, microfone embutido, clip universal." },
  { id: "P18", nome: "Impressora multifuncional Wi-Fi", categoria: "Computadores", preco: 999.00, estoque: 4, desc: "Imprime, copia e digitaliza, Wi-Fi, tanque de tinta." },
  { id: "P19", nome: "Console portátil PlayGo", categoria: "Games", preco: 1499.00, estoque: 5, desc: "Tela 7 polegadas, 64GB, jogos inclusos." },
  { id: "P20", nome: "Controle sem fio Pro Game", categoria: "Games", preco: 259.90, estoque: 15, desc: "Bluetooth, bateria recarregável, vibração." },
];
window.PONTUS_LOJA = {
  nome: "TecnoPonto",
  segmento: "Eletrônicos",
  whatsapp: "(71) 99999-0000",
  whatsappNumero: "5571999990000",
  horario: "Segunda a sábado, das 8h às 18h",
  entrega: "Entrega no mesmo dia na região (a combinar no WhatsApp) e retirada na loja.",
  pagamento: "Pix, cartão e dinheiro. O pedido fecha no WhatsApp com Pix.",
  garantia: "12 meses de garantia nos produtos novos, conforme o fabricante.",
  endereco: "Rua Demo, 123 — Salvador/BA (endereço fictício, demonstração)",
  sobre: "Loja de eletrônicos do bairro: fones, celulares, notebooks e acessórios, com atendimento no WhatsApp.",
};
