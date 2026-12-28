// ==UserScript==
// @name         PokéRogue Farm Bot (doces + vouchers)
// @namespace    leo.pokerogue.farmbot
// @version      0.26.4
// @description  Joga runs sozinho no PokéRogue para farmar doces de um Pokémon (padrão: Fennekin) e vouchers. Painel no canto da tela, tecla F8 liga/desliga.
// @match        https://pokerogue.net/*
// @match        https://www.pokerogue.net/*
// @grant        none
// @sandbox      raw
// @run-at       document-start
// @updateURL    https://raw.githubusercontent.com/DearGod10072005/pokerogue-farmbot/main/pokerogue-farmbot.user.js
// @downloadURL  https://raw.githubusercontent.com/DearGod10072005/pokerogue-farmbot/main/pokerogue-farmbot.user.js
// ==/UserScript==

(function () {
  "use strict";

  // ---------------- acesso à cena de batalha do jogo ----------------
  // Captura o objeto da cena "battle" do Phaser assim que ele é criado (precisa rodar no início da página).
  let SCENE = null;
  (function trapScene() {
    const OP = Object.prototype;
    if (Object.getOwnPropertyDescriptor(OP, "sys")) return;
    const cleanup = () => { try { delete OP.sys; } catch {} };
    try {
      Object.defineProperty(OP, "sys", {
        configurable: true,
        get() { return undefined; },
        set(v) {
          Object.defineProperty(this, "sys", { value: v, writable: true, configurable: true, enumerable: true });
          try { if (v && v.settings && v.settings.key === "battle") { SCENE = this; cleanup(); } } catch {}
        },
      });
    } catch {}
    setTimeout(cleanup, 120000);
  })();
  const sceneOK = () => !!(SCENE && SCENE.ui && typeof SCENE.getPlayerField === "function");

  // =====================================================================
  //  CONFIGURAÇÃO — mude só o que está aqui em cima
  // =====================================================================
  const CONFIG = {
    // Pokémon alvo dos doces. Coloque a linha evolutiva inteira (nomes como aparecem no jogo).
    alvoNomes: ["Fennekin", "Braixen", "Delphox"],
    // Custo do Pokémon na tela de seleção (Fennekin = 3). Define quantos pontos de amizade valem 1 doce.
    alvoCusto: 3,

    // "classico" (doces 3x mais rápidos) ou "infinito" (voucher a cada 50 ondas).
    modoDeJogo: "classico",

    // Número da Pokédex do alvo (Fennekin = 653). Usado para conferir se o time gravado tem o alvo.
    alvoIdEspecie: 653,
    // O time é montado repetindo as teclas que você gravar com o botão "Gravar time" do painel.

    // Slot de save usado pelo bot (0 = primeiro, 4 = último). Use um slot livre!
    slotDeSave: 4,
    // Antes de montar o time, gasta doces: passiva > redução de custo (até o máximo) > ovos
    gastarDoces: true,
    parceirosProvados: [653],  // v0.25.5: iniciais que ganharam muito mais no laboratório (653 = Fennekin); o resto do time continua variando
    variarTime: true,          // v0.22.6: cada run sorteia um time entre os de nota até 10% abaixo do melhor
    // Com "Habilitar Novas Tentativas" ligado no jogo: quantas vezes repetir a mesma onda quando o time cai (0 = nunca)
    tentativasPorOnda: 60,
    maxResetsPorLuta: 5,        // v0.25.4 (Leo, 27/12): teto TOTAL por luta (derrotas + vitórias caras refeitas + repetir a melhor), até a onda ondaResetsTarde
    maxResetsTarde: 10,         // v0.26.4 (Leo, 28/12): era 20; nenhuma das 11 vitórias em 48 runs do laboratório precisou de mais de 10. v0.25.6 (Leo, 27/12): o mesmo teto depois da onda ondaResetsTarde, onde perder joga fora uma run longa
    ondaResetsTarde: 110,
    planoDeTime: true,          // v0.26: em luta 1x1 contra treinador ou chefe, simula a luta inteira (time contra time) antes de trocar ou escolher quem entra
    refazerVitoriaCara: 0,      // v0.26.4 (Leo, 28/12): desligado; refazer vitória cara gastava 40% do tempo da run e só melhorava o time em 18% das lutas. N = refaz até N vezes (metade antes da onda 100, o dobro da 160 em diante)
    tentativasChefeFinal: 60,   // v0.24.9: na onda 200 desistir joga a run inteira fora; tenta mais vezes

    // Aprender golpes novos? true = troca o golpe mais fraco do líder pelo novo.
    aprenderGolpes: true,

    // Recompensa depois de cada onda: "primeiro" (pega o 1º item que der) ou "pular".
    // "melhor" = escolhe pela raridade e pelo que o time precisa (cura/reviver quando alguém está mal);
    // "primeiro" = pega o 1º; "pular" = não pega nada.
    loja: "melhor",
    comprarNaLoja: true,             // compra cura/reviver/bolas/itens X com dinheiro e usa reroll
    rerollSeMelhorMenorQue: 30,      // faz reroll se a melhor recompensa tiver nota menor que isso

    // ---------- Captura ----------
    capturarNovos: true,             // joga Poké Bola em Pokémon selvagem que você ainda não tem
    ordemDasPokebolas: [2, 1, 0, 3], // ordem de preferência: 0=Poké 1=Great 2=Ultra 3=Rogue 4=Master
    maxBolasPorOnda: 6,
    // v0.24.14 (Leo, 25/12): entre as runs gasta os vouchers na máquina de ovos. Lendário do dia primeiro; se já temos
    // esse lendário, usa a máquina de shiny. A máquina de golpes nunca é usada.
    gastarVouchers: true,
    taxaRara: 25,                    // taxa de captura <= isso (ou lendário/mítico) = raro: joga todas as bolas, nunca derrota antes
    masterBallEmLendario: true,
    redistribuirItens: true,
    usarFusao: true,                 // usa DNA Splicer quando uma fusão deixa o time mais forte (o alvo nunca é consumido)
    capturarShiny: true,             // shiny (ou variante de cor) que ainda não temos conta como raro
    montarTimeBalanceado: true,      // troca membros do time pensando em cobertura de tipos e fraquezas, não só força
    pesoSorte: 0.1,                  // quanto cada ponto de sorte (shiny) pesa ao decidir o time (0 = ignora a sorte)
    investirEmCaros: 0.15,           // v0.24.17 (Leo): bônus pra levar inicial caro que ainda pode baixar de custo (doces pro futuro)
    sorteNoTimeInicial: 14,          // v0.24.16 (Leo): pontos de nota por ponto de sorte ao montar o time inicial (shiny 1/2/3 = sorte 1/2/3)
    usarTera: true,                  // terastaliza quando compensa (precisa do Tera Orb; 1 por bioma)
    escolherBioma: true,             // com o Mapa: escolhe o bioma mais fácil pro time (e com mais Pokémon novos)
    usarArmadilhas: true,            // Stealth Rock / Spikes contra treinadores, e conta o dano delas ao trocar
    usarClima: true,                 // Rain Dance / Sunny Day / terrenos quando ajudam o time (Swift Swim, Chlorophyll...)
    treinarReservas: true,           // em luta fácil, manda o Pokémon atrasado de nível pra ganhar XP
    usarCogumelo: true,              // Memory Mushroom: reaprende golpe bom (inclusive golpes de ovo)
    chanceMinimaCaptura: 0.45,       // meta de chance antes de jogar; se a espécie não chega nisso, a meta vira 80% do máximo possível
    // Time cheio ao capturar: false = não coloca no time (ele já fica registrado na Pokédex/seleção).

    // ---------- Anti-ban / descanso ----------
    atrasoMinMs: 350,          // espera mínima entre ações
    atrasoMaxMs: 900,          // espera máxima entre ações
    sessaoMinutos: [60, 120],  // joga entre 60 e 120 min seguidos...
    pausaMinutos: [10, 30],    // ...e depois descansa entre 10 e 30 min
    maxHorasPorDia: 14,        // depois disso para até o dia seguinte
    recarregarMinutos: [45, 75], // recarrega a página de tempos em tempos (memória)

    // Para o bot se o alvo não estiver no time no começo da run.
    pararSeAlvoFaltando: false,
    // Foco total em vencer: o alvo dos doces (Fennekin) é tratado como qualquer outro (pode sair do time / virar fusão).
    focoEmVencer: true,
    // Time enxuto: com vaga no time, o Pokémon capturado entra sozinho e divide o XP. Só captura se ele for forte
    // o bastante pro time (raros/shiny sempre). Até essa onda a exigência é maior (os iniciais precisam do XP).
    timeEnxutoAteOnda: 40,
    completarTime: true,             // depois da onda acima, captura Pokémon fortes (mesmo repetidos) pra encher o time

    // Qualquer tecla que VOCÊ apertar pausa o bot (para você poder jogar/mexer).
    pausarAoTeclar: true,
    registrarJogadaManual: true,   // v0.24.8: com o bot pausado, anota no log o que você joga (golpes, trocas, itens, compras)
  };
  // =====================================================================

  const MOVES = {"pound":[40,100,"NOR"],"karate chop":[50,100,"FIG"],"double slap":[15,85,"NOR"],"comet punch":[18,85,"NOR"],"mega punch":[80,85,"NOR"],"pay day":[40,100,"NOR"],"fire punch":[75,100,"FIR"],"ice punch":[75,100,"ICE"],"thunder punch":[75,100,"ELE"],"scratch":[40,100,"NOR"],"vise grip":[55,100,"NOR"],"guillotine":[250,30,"NOR"],"razor wind":[40,100,"NOR"],"cut":[50,95,"NOR"],"gust":[40,100,"FLY"],"wing attack":[60,100,"FLY"],"fly":[45,95,"FLY"],"bind":[15,85,"NOR"],"slam":[80,75,"NOR"],"vine whip":[45,100,"GRA"],"stomp":[65,100,"NOR"],"double kick":[30,100,"FIG"],"mega kick":[120,75,"NOR"],"jump kick":[100,95,"FIG"],"rolling kick":[60,85,"FIG"],"headbutt":[70,100,"NOR"],"horn attack":[65,100,"NOR"],"fury attack":[15,85,"NOR"],"horn drill":[250,30,"NOR"],"tackle":[40,100,"NOR"],"body slam":[85,100,"NOR"],"wrap":[15,90,"NOR"],"take down":[90,85,"NOR"],"thrash":[96,100,"NOR"],"double-edge":[120,100,"NOR"],"poison sting":[15,100,"POI"],"twineedle":[25,100,"BUG"],"pin missile":[25,95,"BUG"],"bite":[60,100,"DAR"],"sonic boom":[60,90,"NOR"],"acid":[40,100,"POI"],"ember":[40,100,"FIR"],"flamethrower":[90,100,"FIR"],"water gun":[40,100,"WAT"],"hydro pump":[110,80,"WAT"],"surf":[90,100,"WAT"],"ice beam":[90,100,"ICE"],"blizzard":[110,70,"ICE"],"psybeam":[65,100,"PSY"],"bubble beam":[65,100,"WAT"],"aurora beam":[65,100,"ICE"],"hyper beam":[75,90,"NOR"],"peck":[35,100,"FLY"],"drill peck":[80,100,"FLY"],"submission":[80,80,"FIG"],"low kick":[60,100,"FIG"],"counter":[60,100,"FIG"],"seismic toss":[60,100,"FIG"],"strength":[80,100,"NOR"],"absorb":[20,100,"GRA"],"mega drain":[40,100,"GRA"],"razor leaf":[55,95,"GRA"],"solar beam":[60,100,"GRA"],"petal dance":[96,100,"GRA"],"dragon rage":[60,100,"DRA"],"fire spin":[35,85,"FIR"],"thunder shock":[40,100,"ELE"],"thunderbolt":[90,100,"ELE"],"thunder":[110,70,"ELE"],"rock throw":[50,90,"ROC"],"earthquake":[100,100,"GRO"],"fissure":[250,30,"GRO"],"dig":[40,100,"GRO"],"confusion":[50,100,"PSY"],"psychic":[90,100,"PSY"],"quick attack":[40,100,"NOR"],"rage":[20,100,"NOR"],"night shade":[60,100,"GHO"],"bide":[60,100,"NOR"],"self-destruct":[0,100,"NOR"],"egg bomb":[100,75,"NOR"],"lick":[30,100,"GHO"],"smog":[30,70,"POI"],"sludge":[65,100,"POI"],"bone club":[65,85,"GRO"],"fire blast":[110,85,"FIR"],"waterfall":[80,100,"WAT"],"clamp":[35,85,"WAT"],"swift":[60,100,"NOR"],"skull bash":[65,100,"NOR"],"spike cannon":[20,100,"NOR"],"constrict":[10,100,"NOR"],"high jump kick":[130,90,"FIG"],"dream eater":[0,100,"PSY"],"barrage":[15,85,"NOR"],"leech life":[80,100,"BUG"],"sky attack":[70,90,"FLY"],"bubble":[40,100,"WAT"],"dizzy punch":[70,100,"NOR"],"psywave":[60,100,"PSY"],"crabhammer":[100,95,"WAT"],"explosion":[0,100,"NOR"],"fury swipes":[18,80,"NOR"],"bonemerang":[50,90,"GRO"],"rock slide":[75,95,"ROC"],"hyper fang":[80,90,"NOR"],"tri attack":[80,100,"NOR"],"super fang":[60,90,"NOR"],"slash":[80,100,"NOR"],"struggle":[0,100,"NOR"],"triple kick":[10,90,"FIG"],"thief":[60,100,"DAR"],"flame wheel":[60,100,"FIR"],"snore":[0,100,"NOR"],"flail":[60,100,"NOR"],"aeroblast":[100,95,"FLY"],"reversal":[60,100,"FIG"],"powder snow":[40,100,"ICE"],"mach punch":[40,100,"FIG"],"feint attack":[60,100,"DAR"],"sludge bomb":[90,100,"POI"],"mud-slap":[20,100,"GRO"],"octazooka":[65,85,"WAT"],"zap cannon":[120,50,"ELE"],"icy wind":[55,95,"ICE"],"bone rush":[30,90,"GRO"],"outrage":[96,100,"DRA"],"giga drain":[75,100,"GRA"],"rollout":[30,90,"ROC"],"false swipe":[40,100,"NOR"],"spark":[65,100,"ELE"],"fury cutter":[40,95,"BUG"],"steel wing":[70,100,"STE"],"return":[60,100,"NOR"],"present":[60,90,"NOR"],"frustration":[60,100,"NOR"],"sacred fire":[100,95,"FIR"],"magnitude":[60,100,"GRO"],"dynamic punch":[100,50,"FIG"],"megahorn":[120,85,"BUG"],"dragon breath":[60,100,"DRA"],"pursuit":[40,100,"DAR"],"rapid spin":[50,100,"NOR"],"iron tail":[100,75,"STE"],"metal claw":[50,95,"STE"],"vital throw":[70,100,"FIG"],"hidden power":[60,100,"NOR"],"cross chop":[100,80,"FIG"],"twister":[40,100,"DRA"],"crunch":[80,100,"DAR"],"mirror coat":[60,100,"PSY"],"extreme speed":[80,100,"NOR"],"ancient power":[60,100,"ROC"],"shadow ball":[80,100,"GHO"],"future sight":[120,100,"PSY"],"rock smash":[40,100,"FIG"],"whirlpool":[35,85,"WAT"],"beat up":[60,100,"DAR"],"fake out":[0,100,"NOR"],"uproar":[90,100,"NOR"],"spit up":[0,100,"NOR"],"heat wave":[95,90,"FIR"],"facade":[70,100,"NOR"],"focus punch":[45,100,"FIG"],"smelling salts":[70,100,"NOR"],"superpower":[120,100,"FIG"],"revenge":[60,100,"FIG"],"brick break":[75,100,"FIG"],"knock off":[65,100,"DAR"],"endeavor":[60,100,"NOR"],"eruption":[150,100,"FIR"],"secret power":[70,100,"NOR"],"dive":[40,100,"WAT"],"arm thrust":[15,100,"FIG"],"luster purge":[95,100,"PSY"],"mist ball":[95,100,"PSY"],"blaze kick":[85,90,"FIR"],"ice ball":[30,90,"ICE"],"needle arm":[60,100,"GRA"],"hyper voice":[90,100,"NOR"],"poison fang":[50,100,"POI"],"crush claw":[75,95,"NOR"],"blast burn":[75,90,"FIR"],"hydro cannon":[75,90,"WAT"],"meteor mash":[90,90,"STE"],"astonish":[30,100,"GHO"],"weather ball":[50,100,"NOR"],"air cutter":[60,95,"FLY"],"overheat":[130,90,"FIR"],"rock tomb":[60,95,"ROC"],"silver wind":[60,100,"BUG"],"water spout":[150,100,"WAT"],"signal beam":[75,100,"BUG"],"shadow punch":[60,100,"GHO"],"extrasensory":[80,100,"PSY"],"sky uppercut":[85,90,"FIG"],"sand tomb":[35,85,"GRO"],"sheer cold":[250,30,"ICE"],"muddy water":[90,85,"WAT"],"bullet seed":[25,100,"GRA"],"aerial ace":[60,100,"FLY"],"icicle spear":[25,100,"ICE"],"dragon claw":[80,100,"DRA"],"frenzy plant":[75,90,"GRA"],"bounce":[42,85,"FLY"],"mud shot":[55,95,"GRO"],"poison tail":[50,100,"POI"],"covet":[60,100,"NOR"],"volt tackle":[120,100,"ELE"],"magical leaf":[60,100,"GRA"],"leaf blade":[90,100,"GRA"],"rock blast":[25,90,"ROC"],"shock wave":[60,100,"ELE"],"water pulse":[60,100,"WAT"],"doom desire":[140,100,"STE"],"psycho boost":[140,90,"PSY"],"wake-up slap":[70,100,"FIG"],"hammer arm":[100,90,"FIG"],"gyro ball":[60,100,"STE"],"brine":[65,100,"WAT"],"natural gift":[0,100,"NOR"],"feint":[30,100,"NOR"],"pluck":[60,100,"FLY"],"metal burst":[60,100,"STE"],"u-turn":[70,100,"BUG"],"close combat":[120,100,"FIG"],"payback":[50,100,"DAR"],"assurance":[60,100,"DAR"],"fling":[0,100,"DAR"],"trump card":[60,100,"NOR"],"wring out":[60,100,"NOR"],"punishment":[60,100,"DAR"],"last resort":[0,100,"NOR"],"sucker punch":[42,100,"DAR"],"flare blitz":[120,100,"FIR"],"force palm":[60,100,"FIG"],"aura sphere":[80,100,"FIG"],"poison jab":[80,100,"POI"],"dark pulse":[80,100,"DAR"],"night slash":[70,100,"DAR"],"aqua tail":[90,90,"WAT"],"seed bomb":[80,100,"GRA"],"air slash":[75,95,"FLY"],"x-scissor":[80,100,"BUG"],"bug buzz":[90,100,"BUG"],"dragon pulse":[85,100,"DRA"],"dragon rush":[100,75,"DRA"],"power gem":[80,100,"ROC"],"drain punch":[75,100,"FIG"],"vacuum wave":[40,100,"FIG"],"focus blast":[120,70,"FIG"],"energy ball":[90,100,"GRA"],"brave bird":[120,100,"FLY"],"earth power":[90,100,"GRO"],"giga impact":[75,90,"NOR"],"bullet punch":[40,100,"STE"],"avalanche":[60,100,"ICE"],"ice shard":[40,100,"ICE"],"shadow claw":[70,100,"GHO"],"thunder fang":[65,95,"ELE"],"ice fang":[65,95,"ICE"],"fire fang":[65,95,"FIR"],"shadow sneak":[40,100,"GHO"],"mud bomb":[65,85,"GRO"],"psycho cut":[70,100,"PSY"],"zen headbutt":[80,90,"PSY"],"mirror shot":[65,85,"STE"],"flash cannon":[80,100,"STE"],"rock climb":[90,85,"NOR"],"draco meteor":[130,90,"DRA"],"discharge":[80,100,"ELE"],"lava plume":[80,100,"FIR"],"leaf storm":[130,90,"GRA"],"power whip":[120,85,"GRA"],"rock wrecker":[75,90,"ROC"],"cross poison":[70,100,"POI"],"gunk shot":[120,80,"POI"],"iron head":[80,100,"STE"],"magnet bomb":[60,100,"STE"],"stone edge":[100,80,"ROC"],"grass knot":[60,100,"GRA"],"chatter":[65,100,"FLY"],"judgment":[100,100,"NOR"],"bug bite":[60,100,"BUG"],"charge beam":[50,90,"ELE"],"wood hammer":[120,100,"GRA"],"aqua jet":[40,100,"WAT"],"attack order":[90,100,"BUG"],"head smash":[150,80,"ROC"],"double hit":[35,90,"NOR"],"roar of time":[75,90,"DRA"],"spacial rend":[100,95,"DRA"],"crush grip":[60,100,"NOR"],"magma storm":[100,75,"FIR"],"seed flare":[120,85,"GRA"],"ominous wind":[60,100,"GHO"],"shadow force":[60,100,"GHO"],"psyshock":[80,100,"PSY"],"venoshock":[65,100,"POI"],"smack down":[50,100,"ROC"],"storm throw":[60,100,"FIG"],"flame burst":[70,100,"FIR"],"sludge wave":[95,100,"POI"],"heavy slam":[60,100,"STE"],"synchronoise":[0,100,"PSY"],"electro ball":[60,100,"ELE"],"flame charge":[50,100,"FIR"],"low sweep":[65,100,"FIG"],"acid spray":[40,100,"POI"],"foul play":[95,100,"DAR"],"round":[60,100,"NOR"],"echoed voice":[40,100,"NOR"],"chip away":[70,100,"NOR"],"clear smog":[50,100,"POI"],"stored power":[20,100,"PSY"],"scald":[80,100,"WAT"],"hex":[65,100,"GHO"],"sky drop":[30,100,"FLY"],"circle throw":[60,90,"FIG"],"incinerate":[60,100,"FIR"],"acrobatics":[55,100,"FLY"],"retaliate":[70,100,"NOR"],"final gambit":[0,100,"FIG"],"inferno":[100,50,"FIR"],"water pledge":[80,100,"WAT"],"fire pledge":[80,100,"FIR"],"grass pledge":[80,100,"GRA"],"volt switch":[70,100,"ELE"],"struggle bug":[50,100,"BUG"],"bulldoze":[60,100,"GRO"],"frost breath":[60,100,"ICE"],"dragon tail":[60,90,"DRA"],"electroweb":[55,95,"ELE"],"wild charge":[90,100,"ELE"],"drill run":[80,95,"GRO"],"dual chop":[40,90,"DRA"],"heart stamp":[60,100,"PSY"],"horn leech":[75,100,"GRA"],"sacred sword":[90,100,"FIG"],"razor shell":[75,95,"WAT"],"heat crash":[60,100,"FIR"],"leaf tornado":[65,90,"GRA"],"steamroller":[65,100,"BUG"],"night daze":[90,95,"DAR"],"psystrike":[100,100,"PSY"],"tail slap":[25,85,"NOR"],"hurricane":[110,70,"FLY"],"head charge":[120,100,"NOR"],"gear grind":[60,90,"STE"],"searing shot":[100,100,"FIR"],"techno blast":[120,100,"NOR"],"relic song":[75,100,"NOR"],"secret sword":[85,100,"FIG"],"glaciate":[65,95,"ICE"],"bolt strike":[130,85,"ELE"],"blue flare":[130,85,"FIR"],"fiery dance":[80,100,"FIR"],"freeze shock":[70,90,"ICE"],"ice burn":[70,90,"ICE"],"snarl":[55,95,"DAR"],"icicle crash":[85,90,"ICE"],"v-create":[180,95,"FIR"],"fusion flare":[100,100,"FIR"],"fusion bolt":[100,100,"ELE"],"flying press":[100,95,"FIG"],"belch":[0,90,"POI"],"fell stinger":[50,100,"BUG"],"phantom force":[45,100,"GHO"],"parabolic charge":[65,100,"ELE"],"petal blizzard":[90,100,"GRA"],"freeze-dry":[70,100,"ICE"],"disarming voice":[40,100,"FAI"],"draining kiss":[50,100,"FAI"],"play rough":[90,90,"FAI"],"fairy wind":[40,100,"FAI"],"moonblast":[95,100,"FAI"],"boomburst":[140,100,"NOR"],"diamond storm":[100,95,"ROC"],"steam eruption":[110,95,"WAT"],"hyperspace hole":[80,100,"PSY"],"water shuriken":[15,100,"WAT"],"mystical fire":[75,100,"FIR"],"dazzling gleam":[80,100,"FAI"],"nuzzle":[20,100,"ELE"],"hold back":[40,100,"NOR"],"infestation":[20,100,"BUG"],"power-up punch":[40,100,"FIG"],"oblivion wing":[80,100,"FLY"],"thousand arrows":[90,100,"GRO"],"thousand waves":[90,100,"GRO"],"land’s wrath":[90,100,"GRO"],"light of ruin":[140,90,"FAI"],"origin pulse":[110,85,"WAT"],"precipice blades":[120,85,"GRO"],"dragon ascent":[120,100,"FLY"],"hyperspace fury":[100,100,"DAR"],"breakneck blitz":[60,100,"NOR"],"all-out pummeling":[60,100,"FIG"],"supersonic skystrike":[60,100,"FLY"],"acid downpour":[60,100,"POI"],"tectonic rage":[60,100,"GRO"],"continental crush":[60,100,"ROC"],"savage spin-out":[60,100,"BUG"],"never-ending nightmare":[60,100,"GHO"],"corkscrew crash":[60,100,"STE"],"inferno overdrive":[60,100,"FIR"],"hydro vortex":[60,100,"WAT"],"bloom doom":[60,100,"GRA"],"gigavolt havoc":[60,100,"ELE"],"shattered psyche":[60,100,"PSY"],"subzero slammer":[60,100,"ICE"],"devastating drake":[60,100,"DRA"],"black hole eclipse":[60,100,"DAR"],"twinkle tackle":[60,100,"FAI"],"catastropika":[210,100,"ELE"],"first impression":[30,100,"BUG"],"spirit shackle":[90,100,"GHO"],"darkest lariat":[85,100,"DAR"],"sparkling aria":[90,100,"WAT"],"ice hammer":[100,90,"ICE"],"high horsepower":[95,95,"GRO"],"solar blade":[62,100,"GRA"],"leafage":[40,100,"GRA"],"throat chop":[80,100,"DAR"],"pollen puff":[90,100,"BUG"],"anchor shot":[90,100,"STE"],"lunge":[80,100,"BUG"],"fire lash":[90,100,"FIR"],"power trip":[20,100,"DAR"],"burn up":[130,100,"FIR"],"smart strike":[70,100,"STE"],"revelation dance":[100,100,"NOR"],"core enforcer":[100,100,"DRA"],"trop kick":[85,100,"GRA"],"beak blast":[120,100,"FLY"],"clanging scales":[110,100,"DRA"],"dragon hammer":[100,100,"DRA"],"brutal swing":[60,100,"DAR"],"sinister arrow raid":[180,100,"GHO"],"malicious moonsault":[180,100,"DAR"],"oceanic operetta":[195,100,"WAT"],"guardian of alola":[60,100,"FAI"],"soul-stealing 7-star strike":[195,100,"GHO"],"stoked sparksurfer":[175,100,"ELE"],"pulverizing pancake":[210,100,"NOR"],"genesis supernova":[185,100,"PSY"],"shell trap":[150,100,"FIR"],"fleur cannon":[130,90,"FAI"],"psychic fangs":[85,100,"PSY"],"stomping tantrum":[75,100,"GRO"],"shadow bone":[85,100,"GHO"],"accelerock":[40,100,"ROC"],"liquidation":[85,100,"WAT"],"prismatic laser":[80,100,"PSY"],"spectral thief":[90,100,"GHO"],"sunsteel strike":[100,100,"STE"],"moongeist beam":[100,100,"GHO"],"zing zap":[80,100,"ELE"],"nature’s madness":[60,90,"FAI"],"multi-attack":[120,100,"NOR"],"10,000,000 volt thunderbolt":[195,100,"ELE"],"mind blown":[45,100,"FIR"],"plasma fists":[100,100,"ELE"],"photon geyser":[100,100,"PSY"],"light that burns the sky":[200,100,"PSY"],"searing sunraze smash":[200,100,"STE"],"menacing moonraze maelstrom":[200,100,"GHO"],"let’s snuggle forever":[190,100,"FAI"],"splintered stormshards":[190,100,"ROC"],"clangorous soulblaze":[185,100,"DRA"],"zippy zap":[50,100,"ELE"],"splishy splash":[90,100,"WAT"],"floaty fall":[90,95,"FLY"],"pika papow":[60,100,"ELE"],"bouncy bubble":[60,100,"WAT"],"buzzy buzz":[60,100,"ELE"],"sizzly slide":[60,100,"FIR"],"glitzy glow":[80,95,"PSY"],"baddy bad":[80,95,"DAR"],"sappy seed":[100,90,"GRA"],"freezy frost":[100,90,"ICE"],"sparkly swirl":[120,85,"FAI"],"veevee volley":[60,100,"NOR"],"double iron bash":[60,100,"STE"],"dynamax cannon":[100,100,"DRA"],"snipe shot":[85,100,"WAT"],"jaw lock":[80,100,"DAR"],"dragon darts":[50,100,"DRA"],"bolt beak":[80,100,"ELE"],"fishious rend":[80,100,"WAT"],"max flare":[10,100,"FIR"],"max flutterby":[10,100,"BUG"],"max lightning":[10,100,"ELE"],"max strike":[10,100,"NOR"],"max knuckle":[10,100,"FIG"],"max phantasm":[10,100,"GHO"],"max hailstorm":[10,100,"ICE"],"max ooze":[10,100,"POI"],"max geyser":[10,100,"WAT"],"max airstream":[10,100,"FLY"],"max starfall":[10,100,"FAI"],"max wyrmwind":[10,100,"DRA"],"max mindstorm":[10,100,"PSY"],"max rockfall":[10,100,"ROC"],"max quake":[10,100,"GRO"],"max darkness":[10,100,"DAR"],"max overgrowth":[10,100,"GRA"],"max steelspike":[10,100,"STE"],"body press":[80,100,"FIG"],"drum beating":[80,100,"GRA"],"snap trap":[35,100,"STE"],"pyro ball":[120,90,"FIR"],"behemoth blade":[100,100,"STE"],"behemoth bash":[100,100,"STE"],"aura wheel":[110,100,"ELE"],"breaking swipe":[60,100,"DRA"],"branch poke":[40,100,"GRA"],"overdrive":[80,100,"ELE"],"apple acid":[90,100,"GRA"],"grav apple":[90,100,"GRA"],"spirit break":[75,100,"FAI"],"strange steam":[90,95,"FAI"],"false surrender":[80,100,"DAR"],"meteor assault":[85,100,"FIG"],"eternabeam":[80,90,"DRA"],"steel beam":[42,95,"STE"],"expanding force":[80,100,"PSY"],"steel roller":[130,100,"STE"],"scale shot":[25,90,"DRA"],"meteor beam":[60,90,"ROC"],"shell side arm":[90,100,"POI"],"misty explosion":[0,100,"FAI"],"grassy glide":[55,100,"GRA"],"rising voltage":[70,100,"ELE"],"terrain pulse":[50,100,"NOR"],"skitter smack":[70,90,"BUG"],"burning jealousy":[70,100,"FIR"],"lash out":[75,100,"DAR"],"poltergeist":[110,90,"GHO"],"flip turn":[60,100,"WAT"],"triple axel":[20,90,"ICE"],"dual wingbeat":[40,90,"FLY"],"scorching sands":[70,100,"GRO"],"wicked blow":[75,100,"DAR"],"surging strikes":[25,100,"WAT"],"thunder cage":[80,90,"ELE"],"dragon energy":[150,100,"DRA"],"freezing glare":[90,100,"PSY"],"fiery wrath":[90,100,"DAR"],"thunderous kick":[90,100,"FIG"],"glacial lance":[120,100,"ICE"],"astral barrage":[110,100,"GHO"],"eerie spell":[80,100,"PSY"],"dire claw":[80,100,"POI"],"psyshield bash":[90,90,"PSY"],"stone axe":[65,90,"ROC"],"springtide storm":[100,80,"FAI"],"mystical power":[70,90,"PSY"],"raging fury":[120,100,"FIR"],"wave crash":[120,100,"WAT"],"chloroblast":[150,95,"GRA"],"mountain gale":[120,85,"ICE"],"headlong rush":[120,100,"GRO"],"barb barrage":[60,100,"POI"],"esper wing":[80,100,"PSY"],"bitter malice":[75,100,"GHO"],"triple arrows":[90,100,"FIG"],"infernal parade":[65,100,"GHO"],"ceaseless edge":[65,90,"DAR"],"bleakwind storm":[100,80,"FLY"],"wildbolt storm":[100,80,"ELE"],"sandsear storm":[100,80,"GRO"],"g-max wildfire":[10,100,"FIR"],"g-max befuddle":[10,100,"BUG"],"g-max volt crash":[10,100,"ELE"],"g-max gold rush":[10,100,"NOR"],"g-max chi strike":[10,100,"FIG"],"g-max terror":[10,100,"GHO"],"g-max resonance":[10,100,"ICE"],"g-max cuddle":[10,100,"NOR"],"g-max replenish":[10,100,"NOR"],"g-max malodor":[10,100,"POI"],"g-max stonesurge":[10,100,"WAT"],"g-max wind rage":[10,100,"FLY"],"g-max stun shock":[10,100,"ELE"],"g-max finale":[10,100,"FAI"],"g-max depletion":[10,100,"DRA"],"g-max gravitas":[10,100,"PSY"],"g-max volcalith":[10,100,"ROC"],"g-max sandblast":[10,100,"GRO"],"g-max snooze":[10,100,"DAR"],"g-max tartness":[10,100,"GRA"],"g-max sweetness":[10,100,"GRA"],"g-max smite":[10,100,"FAI"],"g-max steelsurge":[10,100,"STE"],"g-max meltdown":[10,100,"STE"],"g-max foam burst":[10,100,"WAT"],"g-max centiferno":[10,100,"FIR"],"g-max vine lash":[10,100,"GRA"],"g-max cannonade":[10,100,"WAT"],"g-max drum solo":[10,100,"GRA"],"g-max fireball":[10,100,"FIR"],"g-max hydrosnipe":[10,100,"WAT"],"g-max one blow":[10,100,"DAR"],"g-max rapid flow":[10,100,"WAT"],"tera blast":[80,100,"NOR"],"axe kick":[120,90,"FIG"],"last respects":[50,100,"GHO"],"lumina crash":[80,100,"PSY"],"order up":[80,100,"DRA"],"jet punch":[60,100,"WAT"],"spin out":[100,100,"STE"],"population bomb":[20,90,"NOR"],"ice spinner":[80,100,"ICE"],"glaive rush":[120,100,"DRA"],"salt cure":[40,100,"ROC"],"triple dive":[35,95,"WAT"],"mortal spin":[30,100,"POI"],"kowtow cleave":[85,100,"DAR"],"flower trick":[70,100,"GRA"],"torch song":[80,100,"FIR"],"aqua step":[80,100,"WAT"],"raging bull":[90,100,"NOR"],"make it rain":[120,95,"STE"],"psyblade":[80,100,"PSY"],"hydro steam":[80,100,"WAT"],"ruination":[60,90,"DAR"],"collision course":[100,100,"FIG"],"electro drift":[100,100,"ELE"],"pounce":[50,100,"BUG"],"trailblaze":[50,100,"GRA"],"chilling water":[50,100,"WAT"],"hyper drill":[120,100,"NOR"],"twin beam":[40,100,"PSY"],"rage fist":[50,100,"GHO"],"armor cannon":[120,100,"FIR"],"bitter blade":[90,100,"FIR"],"double shock":[120,100,"ELE"],"gigaton hammer":[160,100,"STE"],"comeuppance":[60,100,"DAR"],"aqua cutter":[70,100,"WAT"],"blazing torque":[80,100,"FIR"],"wicked torque":[80,100,"DAR"],"noxious torque":[100,100,"POI"],"combat torque":[100,100,"FIG"],"magical torque":[100,100,"FAI"],"blood moon":[130,100,"NOR"],"matcha gotcha":[80,90,"GRA"],"syrup bomb":[60,90,"GRA"],"ivy cudgel":[100,100,"GRA"],"electro shot":[65,100,"ELE"],"tera starstorm":[120,100,"NOR"],"fickle beam":[80,100,"DRA"],"thunderclap":[70,100,"ELE"],"mighty cleave":[95,100,"ROC"],"tachyon cutter":[50,100,"STE"],"hard press":[60,100,"STE"],"alluring voice":[80,100,"FAI"],"temper flare":[75,100,"FIR"],"supercell slam":[100,95,"ELE"],"psychic noise":[75,100,"PSY"],"upper hand":[65,100,"FIG"],"malignant chain":[100,100,"POI"],"nihil light":[100,100,"DRA"]}
;

  const KEY = {
    UP: [38, "ArrowUp"], DOWN: [40, "ArrowDown"], LEFT: [37, "ArrowLeft"], RIGHT: [39, "ArrowRight"],
    ACTION: [32, " ", "Space"], CANCEL: [8, "Backspace"], SUBMIT: [13, "Enter"], STATS: [67, "c", "KeyC"],
  };

  // ---------------- estado persistente ----------------
  // v0.24.3 (Leo pediu): versão no painel. Lê do Tampermonkey; se não der, usa a escrita aqui (manter igual ao @version).
  const BOT_VERSION = (() => { try { if (typeof GM_info !== "undefined" && GM_info.script?.version) return GM_info.script.version; } catch {} return "0.26.4"; })();
  const LS = "farmbot_v1_";
  const load = (k, d) => { try { const v = localStorage.getItem(LS + k); return v == null ? d : JSON.parse(v); } catch { return d; } };
  const save = (k, v) => localStorage.setItem(LS + k, JSON.stringify(v));

  const S = Object.assign({
    running: false,
    runs: 0, waves: 0, bestWave: 0,
    friendship: 0, vouchersPlus: 0, vouchersPremium: 0,
    sessionEndsAt: 0, breakEndsAt: 0, nextReloadAt: 0,
    day: "", activeMsToday: 0,
    loginReloads: 0, unavailableReloads: 0,
    pauseReason: "",
    history: [],                    // últimas runs: onda, tipo de luta, quem derrubou
  }, load("state", {}));
  const persist = () => save("state", S);

  let logLines = load("log", []);
  function log(msg) {
    const line = new Date().toLocaleString("pt-BR") + "  " + msg;
    logLines.push(line);
    if (logLines.length > 3000) logLines = logLines.slice(-3000);
    save("log", logLines);
    console.log("[FarmBot] " + msg);
    renderPanel();
  }

  // ---------------- utilidades ----------------
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const rand = (a, b) => a + Math.random() * (b - a);
  const randMin = ([a, b]) => rand(a, b) * 60000;
  const getMode = () => document.getElementById("touchControls")?.dataset?.uiMode || "";
  const info = () => window.gameInfo || null;
  const today = () => new Date().toLocaleDateString("pt-BR");
  const isTarget = p => p && CONFIG.alvoNomes.some(n => (p.name || "").toLowerCase() === n.toLowerCase());
  const friendshipCap = () => ({ 1: 25, 2: 50, 3: 75, 4: 100, 5: 150, 6: 200, 7: 250, 8: 300, 9: 350, 10: 400 })[CONFIG.alvoCusto] || 75;

  function fireKey(type, k) {
    const [code, key, codeName] = k;
    const ev = new KeyboardEvent(type, { key, code: codeName || key, keyCode: code, which: code, bubbles: true, cancelable: true });
    try {
      Object.defineProperty(ev, "keyCode", { get: () => code });
      Object.defineProperty(ev, "which", { get: () => code });
    } catch {}
    ev.__farmbot = true;
    document.dispatchEvent(ev);
  }
  async function press(name, times = 1) {
    for (let i = 0; i < times; i++) {
      fireKey("keydown", KEY[name]);
      await sleep(rand(55, 110));
      fireKey("keyup", KEY[name]);
      await sleep(rand(180, 320));
    }
  }
  async function waitMode(pred, timeout = 6000) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      const m = getMode();
      if (typeof pred === "string" ? m === pred : pred(m)) return true;
      await sleep(120);
    }
    return false;
  }

  // ---------------- lógica de golpes ----------------
  function moveScore(name, pokeTypes) {
    if (!name) return 0;
    const d = MOVES[name.toLowerCase()];
    if (!d) return 0;
    const [power, acc, type] = d;
    const stab = (pokeTypes || []).some(t => (t || "").slice(0, 3).toUpperCase() === type) ? 1.5 : 1;
    return power * (acc / 100) * stab;
  }
  // ---- versão com acesso ao jogo: considera tipo do inimigo, PP e imunidades ----
  // v0.22.5 (Leo, 15/12: "proíbe ele de pegar Future Sight"): golpe proibido não é aprendido, não vem de TM,
  // não ganha PP Up e não é usado. Aprender golpe novo troca ele primeiro (vale 0 no conjunto).
  const BANNED_MOVES = new Set([248]);                          // 248 = Future Sight
  const banned = mv => { try { return !!mv && BANNED_MOVES.has(mv.id); } catch { return false; } };
  function evalMove(pokemon, mv, enemies) {
    if (!mv || mv.category === 2 || banned(mv)) return 0; // golpe de status / proibido
    if (/\(N\)\s*$/.test(mv.name || "")) return 0; // golpe marcado (N) = não funciona no jogo
    let power = mv.power > 0 ? mv.power : 60;
    const t = MOVES[(mv.name || "").toLowerCase()];
    if (t) power = t[0]; // aplica penalidades (recarga, carregar turno, autodestruição...)
    // v0.24.4 (Leo, 24/12: "tirou Hydro Pump de um Primal Kyogre pra pôr Water Spout"): o poder escrito de golpe
    // situacional engana na hora de aprender. Water Spout/Eruption/Dragon Energy só têm 150 com a vida cheia
    // (caem junto com a vida); Doom Desire acerta 2 turnos depois; Counter/Mirror Coat/Metal Burst dependem de apanhar.
    // Na batalha o dano real continua vindo da simulação do jogo, que já usa a vida do momento.
    const hasA = n => { try { return !!mv.hasAttr && mv.hasAttr(n); } catch { return false; } };
    if (hasA("HpPowerAttr")) power *= 0.55;
    if (hasA("DelayedAttackAttr")) power *= 0.4;
    if (hasA("CounterDamageAttr")) power = Math.min(power, 25);
    const acc = mv.accuracy > 0 ? mv.accuracy : 100;
    let stab = 1;
    try { if (pokemon.getTypes().includes(mv.type)) stab = 1.5; } catch {}
    // físico usa Ataque, especial usa Ataque Especial do próprio Pokémon
    try {
      const atk = pokemon.getStat(1), spa = pokemon.getStat(3);
      if (atk > 0 && spa > 0) stab *= (mv.category === 0 ? atk : spa) / ((atk + spa) / 2);
    } catch {}
    let eff = 1;
    if (enemies.length) {
      eff = Math.max(...enemies.map(e => {
        try { const x = e.getAttackTypeEffectiveness(mv.type, { source: pokemon, move: mv }); return typeof x === "number" ? x : 1; } catch { return 1; }
      }));
    }
    return power * (acc / 100) * stab * eff * hitsOf(pokemon, mv);
  }
  // Dano real simulado pelo jogo: considera físico/especial (Ataque x Defesa, Atq. Esp. x Def. Esp.),
  // tipos, STAB, habilidades, itens, clima. Se não der pra simular, usa a estimativa simples.
  function damageScore(pokemon, mv, enemies) {
    if (!mv || mv.category === 2 || /\(N\)\s*$/.test(mv.name || "")) return 0;
    if (!enemies.length) return evalMove(pokemon, mv, enemies);
    const t = MOVES[(mv.name || "").toLowerCase()];
    const penalty = t && mv.power > 0 ? Math.min(1, t[0] / mv.power) : 1; // recarga, carregar turno, autodestruir...
    const acc = mv.accuracy > 0 ? mv.accuracy / 100 : 1;
    let best = 0;
    for (const e of enemies) {
      const d = simDamage(e, pokemon, mv);
      if (d === null) return evalMove(pokemon, mv, enemies);
      const sc = (Math.min(d, e.hp) + (d >= e.hp ? e.hp * 0.5 : 0)) * acc * penalty * fxMult(pokemon, e, mv, d, d >= e.hp);
      if (sc > best) best = sc;
    }
    return best;
  }
  function sceneBestMoveSlot(bad) {
    const h = SCENE.ui.getHandler();
    const fi = (h && typeof h.fieldIndex === "number") ? h.fieldIndex : 0;
    const pokemon = SCENE.getPlayerField()[fi];
    if (!pokemon) return null;
    const enemies = SCENE.getEnemyField().filter(e => e && !e.isFainted());
    const moveset = pokemon.getMoveset();
    let best = -1, bestScore = -1;
    moveset.forEach((pm, i) => {
      if (!pm || bad.has(i)) return;
      try { if (!pm.isUsable(pokemon, false, true)[0]) return; } catch {}
      const sc = damageScore(pokemon, pm.getMove(), enemies);
      if (sc > bestScore) { bestScore = sc; best = i; }
    });
    return best < 0 ? null : best;
  }
  // Decide o que fazer ao aprender golpe: índice para esquecer, ou -1 para recusar o golpe novo.
  function sceneLearnDecision() {
    const h = SCENE.ui.getHandler();
    const pokemon = h?.pokemon, newMove = h?.newMove;
    if (!pokemon || !newMove) return null;
    const cur = pokemon.getMoveset().map(pm => pm?.getMove()).filter(Boolean);
    const setValue = moves => movesetValue(pokemon, moves);
    let bestI = 4, bestV = setValue(cur);           // 4 = não aprender
    const base = bestV;
    for (let i = 0; i < cur.length; i++) {
      const v = setValue(cur.map((m, j) => (j === i ? newMove : m)));
      if (v > Math.max(bestV + 0.5, base * 1.03)) { bestV = v; bestI = i; }   // v0.24.4: só troca se melhorar 3%+ (evita trocar golpe bom por outro quase igual)
    }
    return bestI === 4 ? -1 : bestI;
  }
  // Valor do conjunto: o melhor golpe de cada TIPO conta inteiro (cobertura), repetidos contam só 25%.
  // Um golpe de buff útil (ex.: Swords Dance/Nasty Plot) vale um pouco; status inútil vale 0.
  // Clima/armadilha/Protect/Fake Out contam um pouco (o bot sabe usar).
  function movesetValue(pokemon, moves) {
    const myStat = (() => { try { return pokemon.getStat(1) >= pokemon.getStat(3) ? 1 : 3; } catch { return 1; } })();
    {
      const byType = {};
      let extra = 0, setup = 0;
      const late = CONFIG.modoDeJogo === "classico" && (SCENE?.currentBattle?.waveIndex || 0) >= 60;
      for (const mv of moves) {
        let v = evalMove(pokemon, mv, []);
        // v0.25: as duas lutas que mais encerram a run no fim são sempre contra Dragão: Mega Rayquaza do rival (195) e
        // Eternatus (200). Da onda 60 em diante, golpe de Gelo, Fada ou Dragão vale mais (Gelo bate 4x no Rayquaza).
        if (v > 0 && late) v *= mv.type === 14 ? 1.4 : mv.type === 17 || mv.type === 15 ? 1.2 : 1;
        if (v <= 0) {
          const fx = statEffects(mv).self;
          const sp = 12 * Math.max(0, fx[myStat] || 0) + 6 * Math.max(0, fx[5] || 0) + 3 * (Math.max(0, fx[2] || 0) + Math.max(0, fx[4] || 0))
            + (moves.some(isStackMove) ? 5 * Object.values(fx).reduce((a, x) => a + Math.max(0, x), 0) : 0);
          if (sp >= 15) setup = Math.max(setup, Math.min(30, sp));  // Swords Dance, Dragon Dance, Calm Mind, Quiver Dance...
          continue;
        }
        if (byType[mv.type] === undefined || v > byType[mv.type]) { if (byType[mv.type] !== undefined) extra += byType[mv.type]; byType[mv.type] = v; }
        else extra += v;
      }
      return Object.values(byType).reduce((a, b) => a + b, 0) + extra * 0.25 + setup + utilityValue(pokemon, moves);
    }
  }

  // v0.21: quanto um golpe novo (TM) melhora o conjunto de golpes de p (0 = nada; 0.3 = +30%)
  function moveGain(p, moveId) {
    try {
      if (!p || p.isFainted() || (p.isTmCompatible && !p.isTmCompatible(moveId, true))) return 0;
      const ms = p.getMoveset().filter(Boolean);
      if (!ms.length || ms.some(m => m.moveId === moveId)) return 0;
      const nm = new ms[0].constructor(moveId).getMove();
      if (!nm) return 0;
      const cur = ms.map(pm => pm.getMove()).filter(Boolean);
      const base = movesetValue(p, cur);
      let best = base;
      if (cur.length < 4) best = movesetValue(p, cur.concat([nm]));
      else for (let i = 0; i < cur.length; i++) best = Math.max(best, movesetValue(p, cur.map((m, j) => (j === i ? nm : m))));
      return base > 0 ? (best - base) / base : (best > 0 ? 1 : 0);
    } catch { return 0; }
  }
  function tmPlan(moveId) {
    try {
      const party = SCENE.getPlayerParty();
      // só vale para quem luta de verdade: os 4 mais fortes
      const strong = party.filter(p => !p.isFainted()).sort((a, b) => (b.level * 1000 + statSum(b)) - (a.level * 1000 + statSum(a))).slice(0, 4);
      let best = null;
      for (const p of strong) { const g = moveGain(p, moveId); if (g > 0 && (!best || g > best.g)) best = { p, g }; }
      return best;
    } catch { return null; }
  }

  function bestMoveSlot(bad) {
    if (sceneOK()) {
      try { const r = sceneBestMoveSlot(bad); if (r !== null) return r; } catch (e) { console.warn(e); }
    }
    const lead = info()?.party?.[0];
    const moves = lead?.moveset || [];
    let best = -1, bestScore = -1;
    moves.forEach((m, i) => {
      if (bad.has(i)) return;
      const s = moveScore(m, lead.types);
      if (s > bestScore) { bestScore = s; best = i; }
    });
    if (best < 0) {
      for (let i = 0; i < 4; i++) if (!bad.has(i)) return i;
      return 0;
    }
    return best;
  }
  function weakestMoveSlot() {
    const lead = info()?.party?.[0];
    const moves = lead?.moveset || [];
    let worst = 0, worstScore = Infinity;
    moves.forEach((m, i) => {
      const s = moveScore(m, lead.types);
      if (s < worstScore) { worstScore = s; worst = i; }
    });
    return worst;
  }

  // ---------------- contexto da run ----------------
  const ctx = {
    prevMode: "", lastMainMode: "", modeSince: Date.now(), sameModeActs: 0,
    inRun: false, lastWave: 0, lastInfo: null, checkedTeam: false,
    badSlots: new Set(), pendingSlot: -1,
    shopTry: 0, shopCursor: 0, shopWave: -1, shopBuys: 0, rerolls: 0, lastRewardId: "", partyTried: new Set(), wantBall: -1, forceSlot: -1, releaseTarget: -1, catchTarget: null, unsafeLogged: false, switchedWave: -1, switchTarget: -1, swWave: -1, swCount: 0, statusTries: 0, riskyHits: 0, ballFailWave: -1, moveOpt: -1, delayed: {}, healWave: -1, heals: 0, predLogged: "", teraLogged: -1, wantTarget: -1, rewardWave: -1, rebalWave: -1, rewardPicks: 0, stWave: -1, stUsed: new Set(), dTurn: -1, planned: {}, meLogged: "", catchLogged: false, announced: false, lastBallAt: 0, ballsThisWave: 0, wave: 0,
    starterTries: 0, busy: false, lastProgress: Date.now(), lastConfirmAt: 0,
    activeTickAt: Date.now(),
  };

  // v0.26.2 (Leo, 28/12): placar do painel. S.placar = { last: { win, w }, seq: vitórias seguidas até a última run }
  function countRun(win, w) {
    S.placar = { last: { win, w }, seq: win ? (S.placar?.seq || 0) + 1 : 0 };
  }
  // Primeira vez com o placar: recupera as runs que ainda estão no log guardado
  function placarFromLog() {
    if (S.placar || !S.runs) return;
    for (const l of logLines) {
      const m = l.match(/\s(VITÓRIA! Run ganha|Run terminou) na onda (\d+)/);
      if (m) countRun(m[1] !== "Run terminou", +m[2]);
      else if (/\sContadores zerados\.$/.test(l)) S.placar = null;
    }
    if (S.placar) persist();
  }

  // ---------------- novidades da Pokédex (Leo, 28/12): Pokémon e shinies novos ----------------
  // Compara a Pokédex com a última foto dela (a cada onda e nas telas de título e de iniciais) e guarda o que entrou.
  // Bits de caughtAttr no jogo (DexAttr): 2 = shiny, 32 = variante 2, 64 = variante 3.
  const DEX_NAMES = "1:Bulbasaur,Ivysaur,Venusaur,Charmander,Charmeleon,Charizard,Squirtle,Wartortle,Blastoise,Caterpie,Metapod,Butterfree,Weedle,Kakuna,Beedrill,Pidgey,Pidgeotto,Pidgeot,Rattata,Raticate,Spearow,Fearow,Ekans,Arbok,Pikachu,Raichu,Sandshrew,Sandslash,Nidoran♀,Nidorina,Nidoqueen,Nidoran♂,Nidorino,Nidoking,Clefairy,Clefable,Vulpix,Ninetales,Jigglypuff,Wigglytuff,Zubat,Golbat,Oddish,Gloom,Vileplume,Paras,Parasect,Venonat,Venomoth,Diglett,Dugtrio,Meowth,Persian,Psyduck,Golduck,Mankey,Primeape,Growlithe,Arcanine,Poliwag,Poliwhirl,Poliwrath,Abra,Kadabra,Alakazam,Machop,Machoke,Machamp,Bellsprout,Weepinbell,Victreebel,Tentacool,Tentacruel,Geodude,Graveler,Golem,Ponyta,Rapidash,Slowpoke,Slowbro,Magnemite,Magneton,Farfetch’d,Doduo,Dodrio,Seel,Dewgong,Grimer,Muk,Shellder,Cloyster,Gastly,Haunter,Gengar,Onix,Drowzee,Hypno,Krabby,Kingler,Voltorb,Electrode,Exeggcute,Exeggutor,Cubone,Marowak,Hitmonlee,Hitmonchan,Lickitung,Koffing,Weezing,Rhyhorn,Rhydon,Chansey,Tangela,Kangaskhan,Horsea,Seadra,Goldeen,Seaking,Staryu,Starmie,Mr. Mime,Scyther,Jynx,Electabuzz,Magmar,Pinsir,Tauros,Magikarp,Gyarados,Lapras,Ditto,Eevee,Vaporeon,Jolteon,Flareon,Porygon,Omanyte,Omastar,Kabuto,Kabutops,Aerodactyl,Snorlax,Articuno,Zapdos,Moltres,Dratini,Dragonair,Dragonite,Mewtwo,Mew,Chikorita,Bayleef,Meganium,Cyndaquil,Quilava,Typhlosion,Totodile,Croconaw,Feraligatr,Sentret,Furret,Hoothoot,Noctowl,Ledyba,Ledian,Spinarak,Ariados,Crobat,Chinchou,Lanturn,Pichu,Cleffa,Igglybuff,Togepi,Togetic,Natu,Xatu,Mareep,Flaaffy,Ampharos,Bellossom,Marill,Azumarill,Sudowoodo,Politoed,Hoppip,Skiploom,Jumpluff,Aipom,Sunkern,Sunflora,Yanma,Wooper,Quagsire,Espeon,Umbreon,Murkrow,Slowking,Misdreavus,Unown,Wobbuffet,Girafarig,Pineco,Forretress,Dunsparce,Gligar,Steelix,Snubbull,Granbull,Qwilfish,Scizor,Shuckle,Heracross,Sneasel,Teddiursa,Ursaring,Slugma,Magcargo,Swinub,Piloswine,Corsola,Remoraid,Octillery,Delibird,Mantine,Skarmory,Houndour,Houndoom,Kingdra,Phanpy,Donphan,Porygon2,Stantler,Smeargle,Tyrogue,Hitmontop,Smoochum,Elekid,Magby,Miltank,Blissey,Raikou,Entei,Suicune,Larvitar,Pupitar,Tyranitar,Lugia,Ho-Oh,Celebi,Treecko,Grovyle,Sceptile,Torchic,Combusken,Blaziken,Mudkip,Marshtomp,Swampert,Poochyena,Mightyena,Zigzagoon,Linoone,Wurmple,Silcoon,Beautifly,Cascoon,Dustox,Lotad,Lombre,Ludicolo,Seedot,Nuzleaf,Shiftry,Taillow,Swellow,Wingull,Pelipper,Ralts,Kirlia,Gardevoir,Surskit,Masquerain,Shroomish,Breloom,Slakoth,Vigoroth,Slaking,Nincada,Ninjask,Shedinja,Whismur,Loudred,Exploud,Makuhita,Hariyama,Azurill,Nosepass,Skitty,Delcatty,Sableye,Mawile,Aron,Lairon,Aggron,Meditite,Medicham,Electrike,Manectric,Plusle,Minun,Volbeat,Illumise,Roselia,Gulpin,Swalot,Carvanha,Sharpedo,Wailmer,Wailord,Numel,Camerupt,Torkoal,Spoink,Grumpig,Spinda,Trapinch,Vibrava,Flygon,Cacnea,Cacturne,Swablu,Altaria,Zangoose,Seviper,Lunatone,Solrock,Barboach,Whiscash,Corphish,Crawdaunt,Baltoy,Claydol,Lileep,Cradily,Anorith,Armaldo,Feebas,Milotic,Castform,Kecleon,Shuppet,Banette,Duskull,Dusclops,Tropius,Chimecho,Absol,Wynaut,Snorunt,Glalie,Spheal,Sealeo,Walrein,Clamperl,Huntail,Gorebyss,Relicanth,Luvdisc,Bagon,Shelgon,Salamence,Beldum,Metang,Metagross,Regirock,Regice,Registeel,Latias,Latios,Kyogre,Groudon,Rayquaza,Jirachi,Deoxys,Turtwig,Grotle,Torterra,Chimchar,Monferno,Infernape,Piplup,Prinplup,Empoleon,Starly,Staravia,Staraptor,Bidoof,Bibarel,Kricketot,Kricketune,Shinx,Luxio,Luxray,Budew,Roserade,Cranidos,Rampardos,Shieldon,Bastiodon,Burmy,Wormadam,Mothim,Combee,Vespiquen,Pachirisu,Buizel,Floatzel,Cherubi,Cherrim,Shellos,Gastrodon,Ambipom,Drifloon,Drifblim,Buneary,Lopunny,Mismagius,Honchkrow,Glameow,Purugly,Chingling,Stunky,Skuntank,Bronzor,Bronzong,Bonsly,Mime Jr.,Happiny,Chatot,Spiritomb,Gible,Gabite,Garchomp,Munchlax,Riolu,Lucario,Hippopotas,Hippowdon,Skorupi,Drapion,Croagunk,Toxicroak,Carnivine,Finneon,Lumineon,Mantyke,Snover,Abomasnow,Weavile,Magnezone,Lickilicky,Rhyperior,Tangrowth,Electivire,Magmortar,Togekiss,Yanmega,Leafeon,Glaceon,Gliscor,Mamoswine,Porygon-Z,Gallade,Probopass,Dusknoir,Froslass,Rotom,Uxie,Mesprit,Azelf,Dialga,Palkia,Heatran,Regigigas,Giratina,Cresselia,Phione,Manaphy,Darkrai,Shaymin,Arceus,Victini,Snivy,Servine,Serperior,Tepig,Pignite,Emboar,Oshawott,Dewott,Samurott,Patrat,Watchog,Lillipup,Herdier,Stoutland,Purrloin,Liepard,Pansage,Simisage,Pansear,Simisear,Panpour,Simipour,Munna,Musharna,Pidove,Tranquill,Unfezant,Blitzle,Zebstrika,Roggenrola,Boldore,Gigalith,Woobat,Swoobat,Drilbur,Excadrill,Audino,Timburr,Gurdurr,Conkeldurr,Tympole,Palpitoad,Seismitoad,Throh,Sawk,Sewaddle,Swadloon,Leavanny,Venipede,Whirlipede,Scolipede,Cottonee,Whimsicott,Petilil,Lilligant,Basculin,Sandile,Krokorok,Krookodile,Darumaka,Darmanitan,Maractus,Dwebble,Crustle,Scraggy,Scrafty,Sigilyph,Yamask,Cofagrigus,Tirtouga,Carracosta,Archen,Archeops,Trubbish,Garbodor,Zorua,Zoroark,Minccino,Cinccino,Gothita,Gothorita,Gothitelle,Solosis,Duosion,Reuniclus,Ducklett,Swanna,Vanillite,Vanillish,Vanilluxe,Deerling,Sawsbuck,Emolga,Karrablast,Escavalier,Foongus,Amoonguss,Frillish,Jellicent,Alomomola,Joltik,Galvantula,Ferroseed,Ferrothorn,Klink,Klang,Klinklang,Tynamo,Eelektrik,Eelektross,Elgyem,Beheeyem,Litwick,Lampent,Chandelure,Axew,Fraxure,Haxorus,Cubchoo,Beartic,Cryogonal,Shelmet,Accelgor,Stunfisk,Mienfoo,Mienshao,Druddigon,Golett,Golurk,Pawniard,Bisharp,Bouffalant,Rufflet,Braviary,Vullaby,Mandibuzz,Heatmor,Durant,Deino,Zweilous,Hydreigon,Larvesta,Volcarona,Cobalion,Terrakion,Virizion,Tornadus,Thundurus,Reshiram,Zekrom,Landorus,Kyurem,Keldeo,Meloetta,Genesect,Chespin,Quilladin,Chesnaught,Fennekin,Braixen,Delphox,Froakie,Frogadier,Greninja,Bunnelby,Diggersby,Fletchling,Fletchinder,Talonflame,Scatterbug,Spewpa,Vivillon,Litleo,Pyroar,Flabébé,Floette,Florges,Skiddo,Gogoat,Pancham,Pangoro,Furfrou,Espurr,Meowstic,Honedge,Doublade,Aegislash,Spritzee,Aromatisse,Swirlix,Slurpuff,Inkay,Malamar,Binacle,Barbaracle,Skrelp,Dragalge,Clauncher,Clawitzer,Helioptile,Heliolisk,Tyrunt,Tyrantrum,Amaura,Aurorus,Sylveon,Hawlucha,Dedenne,Carbink,Goomy,Sliggoo,Goodra,Klefki,Phantump,Trevenant,Pumpkaboo,Gourgeist,Bergmite,Avalugg,Noibat,Noivern,Xerneas,Yveltal,Zygarde,Diancie,Hoopa,Volcanion,Rowlet,Dartrix,Decidueye,Litten,Torracat,Incineroar,Popplio,Brionne,Primarina,Pikipek,Trumbeak,Toucannon,Yungoos,Gumshoos,Grubbin,Charjabug,Vikavolt,Crabrawler,Crabominable,Oricorio,Cutiefly,Ribombee,Rockruff,Lycanroc,Wishiwashi,Mareanie,Toxapex,Mudbray,Mudsdale,Dewpider,Araquanid,Fomantis,Lurantis,Morelull,Shiinotic,Salandit,Salazzle,Stufful,Bewear,Bounsweet,Steenee,Tsareena,Comfey,Oranguru,Passimian,Wimpod,Golisopod,Sandygast,Palossand,Pyukumuku,Type: Null,Silvally,Minior,Komala,Turtonator,Togedemaru,Mimikyu,Bruxish,Drampa,Dhelmise,Jangmo-o,Hakamo-o,Kommo-o,Tapu Koko,Tapu Lele,Tapu Bulu,Tapu Fini,Cosmog,Cosmoem,Solgaleo,Lunala,Nihilego,Buzzwole,Pheromosa,Xurkitree,Celesteela,Kartana,Guzzlord,Necrozma,Magearna,Marshadow,Poipole,Naganadel,Stakataka,Blacephalon,Zeraora,Meltan,Melmetal,Grookey,Thwackey,Rillaboom,Scorbunny,Raboot,Cinderace,Sobble,Drizzile,Inteleon,Skwovet,Greedent,Rookidee,Corvisquire,Corviknight,Blipbug,Dottler,Orbeetle,Nickit,Thievul,Gossifleur,Eldegoss,Wooloo,Dubwool,Chewtle,Drednaw,Yamper,Boltund,Rolycoly,Carkol,Coalossal,Applin,Flapple,Appletun,Silicobra,Sandaconda,Cramorant,Arrokuda,Barraskewda,Toxel,Toxtricity,Sizzlipede,Centiskorch,Clobbopus,Grapploct,Sinistea,Polteageist,Hatenna,Hattrem,Hatterene,Impidimp,Morgrem,Grimmsnarl,Obstagoon,Perrserker,Cursola,Sirfetch’d,Mr. Rime,Runerigus,Milcery,Alcremie,Falinks,Pincurchin,Snom,Frosmoth,Stonjourner,Eiscue,Indeedee,Morpeko,Cufant,Copperajah,Dracozolt,Arctozolt,Dracovish,Arctovish,Duraludon,Dreepy,Drakloak,Dragapult,Zacian,Zamazenta,Eternatus,Kubfu,Urshifu,Zarude,Regieleki,Regidrago,Glastrier,Spectrier,Calyrex,Wyrdeer,Kleavor,Ursaluna,Basculegion,Sneasler,Overqwil,Enamorus,Sprigatito,Floragato,Meowscarada,Fuecoco,Crocalor,Skeledirge,Quaxly,Quaxwell,Quaquaval,Lechonk,Oinkologne,Tarountula,Spidops,Nymble,Lokix,Pawmi,Pawmo,Pawmot,Tandemaus,Maushold,Fidough,Dachsbun,Smoliv,Dolliv,Arboliva,Squawkabilly,Nacli,Naclstack,Garganacl,Charcadet,Armarouge,Ceruledge,Tadbulb,Bellibolt,Wattrel,Kilowattrel,Maschiff,Mabosstiff,Shroodle,Grafaiai,Bramblin,Brambleghast,Toedscool,Toedscruel,Klawf,Capsakid,Scovillain,Rellor,Rabsca,Flittle,Espathra,Tinkatink,Tinkatuff,Tinkaton,Wiglett,Wugtrio,Bombirdier,Finizen,Palafin,Varoom,Revavroom,Cyclizar,Orthworm,Glimmet,Glimmora,Greavard,Houndstone,Flamigo,Cetoddle,Cetitan,Veluza,Dondozo,Tatsugiri,Annihilape,Clodsire,Farigiraf,Dudunsparce,Kingambit,Great Tusk,Scream Tail,Brute Bonnet,Flutter Mane,Slither Wing,Sandy Shocks,Iron Treads,Iron Bundle,Iron Hands,Iron Jugulis,Iron Moth,Iron Thorns,Frigibax,Arctibax,Baxcalibur,Gimmighoul,Gholdengo,Wo-Chien,Chien-Pao,Ting-Lu,Chi-Yu,Roaring Moon,Iron Valiant,Koraidon,Miraidon,Walking Wake,Iron Leaves,Dipplin,Poltchageist,Sinistcha,Okidogi,Munkidori,Fezandipiti,Ogerpon,Archaludon,Hydrapple,Gouging Fire,Raging Bolt,Iron Boulder,Iron Crown,Terapagos,Pecharunt|2019:Alola Rattata,Alola Raticate|2026:Alola Raichu,Alola Sandshrew,Alola Sandslash|2037:Alola Vulpix,Alola Ninetales|2050:Alola Diglett,Alola Dugtrio,Alola Meowth,Alola Persian|2074:Alola Geodude,Alola Graveler,Alola Golem|2088:Alola Grimer,Alola Muk|2103:Alola Exeggutor|2105:Alola Marowak|2658:Greninja|2670:Eternal Floette|4052:Galar Meowth|4077:Galar Ponyta,Galar Rapidash,Galar Slowpoke,Galar Slowbro|4083:Galar Farfetchd|4110:Galar Weezing|4122:Galar Mr Mime|4144:Galar Articuno,Galar Zapdos,Galar Moltres|4199:Galar Slowking|4222:Galar Corsola|4263:Galar Zigzagoon,Galar Linoone|4554:Galar Darumaka,Galar Darmanitan|4562:Galar Yamask|4618:Galar Stunfisk|6058:Hisui Growlithe,Hisui Arcanine|6100:Hisui Voltorb,Hisui Electrode|6157:Hisui Typhlosion|6211:Hisui Qwilfish|6215:Hisui Sneasel|6503:Hisui Samurott|6549:Hisui Lilligant,Hisui Basculin|6570:Hisui Zorua,Hisui Zoroark|6628:Hisui Braviary|6705:Hisui Sliggoo,Hisui Goodra|6713:Hisui Avalugg|6724:Hisui Decidueye|8128:Paldea Tauros|8194:Paldea Wooper|8901:Bloodmoon Ursaluna";
  let dexNameMap = null;
  function dexName(id) {
    if (!dexNameMap) {
      dexNameMap = {};
      for (const part of DEX_NAMES.split("|")) { const k = part.indexOf(":"); part.slice(k + 1).split(",").forEach((n, i) => { dexNameMap[+part.slice(0, k) + i] = n; }); }
    }
    return dexNameMap[id] || `nº ${id}`;
  }
  const dexAttrOf = id => { try { return BigInt(SCENE.gameData.dexData[id]?.caughtAttr || 0); } catch { return 0n; } };
  const shinyTiers = a => (a & 2n) ? [1, ...((a & 32n) ? [2] : []), ...((a & 64n) ? [3] : [])] : [];
  function dexCheck() {
    if (!sceneOK() || !SCENE.gameData?.dexData) return;
    const old = load("dexSnap", null), snap = old ? { ...old.d } : {}, found = [];
    let changed = !old;
    for (const id of Object.keys(SCENE.gameData.dexData)) {
      const e = SCENE.gameData.dexData[id], a = dexAttrOf(id);
      if (!a) continue;
      const o = snap[id] || [0, 0, 0], bits = Number(a & 98n) | 1;          // 1 = já temos; 2/32/64 = shinies
      const now = [bits | o[0], e.caughtCount || 0, e.hatchedCount || 0];
      const had = shinyTiers(BigInt(o[0])), sh = shinyTiers(a).filter(x => !had.includes(x));
      if (old && (!o[0] || sh.length)) found.push({ id: +id, t: Date.now(), n: o[0] ? 0 : 1, s: sh, src: now[2] > o[2] ? "ovo" : now[1] > o[1] ? "captura" : "evolução" });
      if (now.some((x, i) => x !== o[i])) { snap[id] = now; changed = true; }
    }
    if (!Object.keys(snap).length) return;                                    // conta ainda não carregou
    if (changed) save("dexSnap", { since: old?.since || Date.now(), d: snap });
    // mais de 250 de uma vez é outra conta ou um save importado, não novidade
    if (!found.length || found.length > 250) return;
    save("dexNews", load("dexNews", []).concat(found).slice(-3000));
    for (const f of found) if (f.s.length) log(`SHINY novo na Pokédex: ${dexName(f.id)} ${"★".repeat(Math.max(...f.s))} (${f.src}).`);
    const nn = found.filter(f => f.n);
    if (nn.length) log(`Pokédex: ${nn.length} Pokémon novo(s): ${nn.slice(0, 8).map(f => dexName(f.id)).join(", ")}${nn.length > 8 ? "..." : ""}.`);
  }
  // Recarregar a página pode desfazer uma captura que não foi salva: só mostra o que ainda está na Pokédex
  function dexNews(desde) {
    const L = load("dexNews", []).filter(f => f.t >= desde).reverse();
    if (!sceneOK()) return L;
    return L.map(f => { const a = dexAttrOf(f.id), ok = shinyTiers(a); return { ...f, n: a ? f.n : 0, s: f.s.filter(x => ok.includes(x)) }; }).filter(f => f.n || f.s.length);
  }
  let newsDays = 0;                                                            // 0 = tudo, 1 = hoje, 7 = últimos 7 dias
  function newsText() {
    const d = new Date(); d.setHours(0, 0, 0, 0);
    const L = dexNews(newsDays ? d.getTime() - (newsDays - 1) * 86400000 : 0);
    const when = t => new Date(t).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
    const sh = L.filter(f => f.s.length), nn = L.filter(f => f.n), since = load("dexSnap", null)?.since;
    return [
      `Contando desde ${since ? when(since) : "a próxima onda"}`, "",
      `✨ SHINIES NOVOS (${sh.length})`, ...(sh.length ? sh.map(f => `${"★".repeat(Math.max(...f.s))} ${dexName(f.id)} | ${f.src} | ${when(f.t)}`) : ["nenhum ainda"]), "",
      `🆕 POKÉMON NOVOS (${nn.length})`, ...(nn.length ? nn.map(f => `${dexName(f.id)}${f.s.length ? " ✨" : ""} | ${f.src} | ${when(f.t)}`) : ["nenhum ainda"]),
    ].join("\n");
  }
  function renderNews() {
    panel.querySelector("#fb-news-text").textContent = newsText();
    panel.querySelectorAll("[data-news]").forEach(b => { b.style.fontWeight = +b.dataset.news === newsDays ? "bold" : "normal"; });
  }

  function onModeChange(from, to) {
    ctx.prevMode = from;
    ctx.modeSince = Date.now();
    ctx.sameModeActs = 0;
    ctx.lastProgress = Date.now();
    if (!["OPTION_SELECT", "CONFIRM", "MESSAGE"].includes(to)) ctx.lastMainMode = to;
    if (to === "TITLE" || to === "STARTER_SELECT") { try { dexCheck(); } catch (e) { console.warn(e); } }
    if (to === "COMMAND") { ctx.inRun = true; ctx.starterTries = 0; }
    // v0.24.11 (log 18): depois de recusar a nova tentativa o jogo às vezes vai direto pra escolha de iniciais sem
    // passar pelo título; aí a run não era contada e a 2ª montagem de time parava o bot ("Não consegui montar o time")
    if (to === "TITLE" || (to === "STARTER_SELECT" && ctx.inRun)) {
      // v0.22.5 (log 15/12): voltar pro título com o time vivo (ex.: tecla na onda 1) não é derrota; não entra no histórico
      const parts = String(ctx.lastTeam || "").split(", ").filter(Boolean);
      const alive = parts.length && parts.some(x => !/ 0\/\d+$/.test(x));
      if (ctx.inRun && alive && ctx.lastWave >= 200) {
        S.runs++; S.wins = (S.wins || 0) + 1; countRun(true, ctx.lastWave); S.retry = null; S.lastFaint = null; S.lastFaint2 = null; persist();
        log(`VITÓRIA! Run ganha na onda ${ctx.lastWave}. Vitórias: ${S.wins} de ${S.runs} runs. Time: ${ctx.lastTeam}`);
      }
      else if (ctx.inRun && alive) log(`Voltou pro título na onda ${ctx.lastWave} com o time de pé; não conto como derrota.`);
      else if (ctx.inRun) {
        S.runs++; countRun(false, ctx.lastWave); S.retry = null; S.lastFaint = null; S.lastFaint2 = null; persist();
        log(`Run terminou na onda ${ctx.lastWave}. Runs: ${S.runs}. Último time: ${ctx.lastTeam || "?"} | Último inimigo: ${ctx.lastEnemy || "?"}`);
        try { deathSummary(); } catch (e) { console.warn(e); }
      }
      ctx.inRun = false; ctx.checkedTeam = false; ctx.lastWave = 0; ctx.starterTries = 0;
    }
    if (to === "MODIFIER_SELECT" && !["PARTY", "OPTION_SELECT", "CONFIRM", "SUMMARY", "MESSAGE"].includes(from) && ctx.rewardWave !== (info()?.wave || 0)) {
      ctx.shopTry = 0; ctx.shopCursor = 0;
    }
    if (from === "FIGHT" && to !== "FIGHT") ctx.badSlots.clear();
  }

  // Resumo automático da morte + histórico das últimas runs (pra achar o padrão: quem/onde mata o time)
  function deathSummary() {
    const fa = (ctx.runFaints || []).filter(f => f.wave >= (ctx.lastWave || 0) - 2);
    const by = {};
    for (const f of fa) for (const n of String(f.by).split("+")) by[n] = (by[n] || 0) + 1;
    const top = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n, c]) => `${n} (${c})`).join(", ");
    const kind = ctx.lastKind || "?";
    const cat = /treinador/.test(kind) ? "treinador" : ctx.lastBoss ? "chefe" : /encontro/.test(kind) ? "evento" : "selvagem";
    const gap = ctx.lvGap ? `nível médio do time ${ctx.lvGap.me} x inimigo ${ctx.lvGap.en}` : "";
    // v0.23: dinheiro do começo da onda (no fim da run o jogo já zerou) e causa provável
    const ws = ctx.waveStart && ctx.waveStart.w >= (ctx.lastWave || 0) - 1 ? ctx.waveStart : null;
    const money = ws ? `₽${ws.money}` : "?";
    const causes = [];
    if (ctx.lvGap && ctx.lvGap.me < ctx.lvGap.en - 1) causes.push(`time ${ctx.lvGap.en - ctx.lvGap.me} níveis abaixo`);
    const sweep = Object.entries(by).sort((a, b) => b[1] - a[1])[0];
    if (sweep && sweep[1] >= 3) causes.push(`${sweep[0]} derrubou ${sweep[1]} sozinho (faltou resposta pra ele)`);
    if (ws && ws.down >= 2) causes.push(`já começou a onda com ${ws.down} desmaiados`);
    else if (ws && ws.hp < 0.6) causes.push(`começou a onda com ${Math.round(ws.hp * 100)}% da vida total`);
    if (ws && ws.down >= 1 && ws.money < 3000) causes.push("sem dinheiro pra reviver");
    if ((ctx.catchFaints || 0) >= 1 && ctx.catchFaintWave === ctx.lastWave) causes.push("perdeu Pokémon tentando capturar");
    if (ctx.lastBoss && !/treinador/.test(kind)) causes.push("chefe selvagem");
    const cause = causes.length ? causes.join("; ") : "luta equilibrada que virou (veja as últimas jogadas acima)";
    log(`RESUMO: morreu na onda ${ctx.lastWave} (${kind}). Quem mais derrubou: ${top || "?"}. ${gap}. Dinheiro no começo da onda ${money}.`);
    log(`CAUSA PROVÁVEL: ${cause}.`);
    // relatório guardado à parte (as últimas 15 mortes, com as últimas jogadas), pra não se perder quando o log gira
    try {
      const lines = (() => { try { return logLines.slice(); } catch { return []; } })();
      const plays = lines.filter(l => /\sT(\(dupla\))?:|Mandando|trocando|Nova tentativa/.test(l)).slice(-10);
      const reps = (() => { try { return load("deaths", []); } catch { return []; } })();
      reps.push({ at: new Date().toLocaleString(), wave: ctx.lastWave, kind, top, gap: ctx.lvGap || null, money, cause, team: ctx.lastTeam || "", enemy: ctx.lastEnemy || "", plays });
      save("deaths", reps.slice(-15));
    } catch (e) { console.warn(e); }
    S.history = (S.history || []).concat([{ w: ctx.lastWave, cat, k: kind, top: Object.keys(by)[0] || "?", gap: ctx.lvGap || null, cause: causes[0] ? causes[0].replace(/[0-9]+/g, "N").replace(/^.* derrubou N sozinho.*$/, "um inimigo varreu o time") : "equilibrada" }]).slice(-30);
    persist();
    const h = S.history;
    if (h.length >= 3) {
      const avg = Math.round(h.reduce((a, x) => a + x.w, 0) / h.length);
      const cats = {}; for (const x of h) cats[x.cat] = (cats[x.cat] || 0) + 1;
      const under = h.filter(x => x.gap && x.gap.me < x.gap.en).length;
      const buckets = {}; for (const x of h) { const b = `${Math.floor(x.w / 25) * 25}-${Math.floor(x.w / 25) * 25 + 24}`; buckets[b] = (buckets[b] || 0) + 1; }
      const cz = {}; for (const x of h) if (x.cause) cz[x.cause] = (cz[x.cause] || 0) + 1;
      const czs = Object.entries(cz).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} (${v})`).join(", ");
      if (czs) log(`CAUSAS MAIS COMUNS: ${czs}.`);
      log(`HISTÓRICO (${h.length} runs): onda média ${avg}, melhor ${Math.max(...h.map(x => x.w))}. Mortes por tipo: ${Object.entries(cats).map(([k, v]) => `${k} ${v}`).join(", ")}. Por faixa: ${Object.entries(buckets).sort((a, b) => parseInt(a[0]) - parseInt(b[0])).map(([k, v]) => `${k}: ${v}`).join(", ")}. Time com nível menor que o inimigo em ${under} de ${h.length}.`);
    }
    ctx.runFaints = [];
  }

  const pkDesc = p => `${p.name} Nv.${p.level} ${p.hp}/${p.getMaxHp()}`;
  // v0.24.8 (Leo, 24/12: quer comparar as jogadas dele com as do bot): com o bot pausado, olha o jogo a cada volta
  // do loop e anota o que mudou: onda nova, golpes usados (nossos e do inimigo), quem entrou em campo,
  // itens/recompensas novas, dinheiro gasto e capturas. Linhas começam com "[você]".
  function watchManual() {
    if (!CONFIG.registrarJogadaManual || !sceneOK()) return;
    const b = SCENE.currentBattle; if (!b) return;
    const M = ctx.man || (ctx.man = { hist: {} });
    const wv = b.waveIndex || 0;
    const party = SCENE.getPlayerParty();
    const modsNow = {};
    try { for (const m of (SCENE.modifiers || [])) { const k = String(m.type?.id || m.constructor?.name || "?") + (m.pokemonId ? "@" + m.pokemonId : ""); modsNow[k] = (modsNow[k] || 0) + (m.stackCount || 1); } } catch {}
    const money = SCENE.money || 0;
    const fieldIds = SCENE.getPlayerField().filter(Boolean).map(p => p.id);
    if (!M.init) {
      Object.assign(M, { init: true, wave: wv, mods: modsNow, money, field: fieldIds, size: party.length });
      try { for (const mon of SCENE.getField()) if (mon?.getMoveHistory) M.hist[mon.id] = mon.getMoveHistory().length; } catch {}
      return;
    }
    if (wv !== M.wave) {
      M.wave = wv;
      const kind = b.trainer ? `treinador ${b.trainer.config?.name || b.trainer.name || ""}` : (b.battleType === 3 ? "encontro misterioso" : "selvagem");
      log(`[você] Onda ${wv} (${kind}${b.double ? ", dupla" : ""}) | Inimigos: ${SCENE.getEnemyParty().map(pkDesc).join(", ") || "-"} | Time: ${party.map(pkDesc).join(", ")} | ₽${money}`);
    }
    for (const id of fieldIds) if (!M.field.includes(id)) { const p = party.find(x => x.id === id); if (p) log(`[você] ${p.name} entrou em campo (${p.hp}/${p.getMaxHp()}).`); }
    M.field = fieldIds;
    // golpes: histórico de cada Pokémon em campo (zera quando troca)
    const field = (() => { try { return SCENE.getField(); } catch { return []; } })();
    const nameOf = (mon, id) => { try { const pm = mon.getMoveset().find(x => x?.moveId === id || x?.getMove()?.id === id); if (pm) return pm.getMove().name; } catch {} return `golpe #${id}`; };
    const RES = { 2: " (falhou)", 3: " (errou)" };   // MoveResult: 0 PENDING, 1 SUCCESS, 2 FAIL, 3 MISS, 4 OTHER
    for (const mon of field) {
      if (!mon || !mon.getMoveHistory) continue;
      let h = []; try { h = mon.getMoveHistory() || []; } catch {}
      const key = mon.id, prev = M.hist[key];
      if (prev !== undefined && h.length < prev) { M.hist[key] = h.length; continue; }   // trocou: histórico zerou
      for (let i = prev || 0; i < h.length; i++) {
        const tm = h[i]; if (!tm || tm.move === undefined || tm.move === 0) continue;
        const tg = (tm.targets || []).map(t => field[t]?.name).filter(Boolean).join(" e ");
        const mine = !!mon.isPlayer?.();
        log(`[você] ${mine ? "" : "  inimigo "}${mon.name} usou ${nameOf(mon, tm.move)}${tg ? " em " + tg : ""}${RES[tm.result] || ""}${mine ? ` | vida ${mon.hp}/${mon.getMaxHp()}` : ""}`);
      }
      M.hist[key] = h.length;
    }
    { const on = new Set(field.filter(Boolean).map(m => String(m.id))); for (const k of Object.keys(M.hist)) if (!on.has(k)) delete M.hist[k]; }   // saiu de campo: volta do zero
    // itens novos (recompensa escolhida, item segurado, transferência)
    for (const k of Object.keys(modsNow)) {
      const d = modsNow[k] - (M.mods[k] || 0);
      if (d > 0) { const [id, pid] = k.split("@"); const who = pid ? party.find(p => String(p.id) === pid)?.name : ""; log(`[você] pegou ${id}${who ? " em " + who : ""}${d > 1 ? " x" + d : ""}.`); }
    }
    M.mods = modsNow;
    if (money < M.money) log(`[você] gastou ₽${M.money - money} (sobrou ₽${money}).`);
    M.money = money;
    if (party.length > M.size) log(`[você] ${party[party.length - 1]?.name || "Pokémon"} entrou no time.`);
    else if (party.length < M.size) log(`[você] time ficou com ${party.length} Pokémon.`);
    M.size = party.length;
  }
  function trackWave() {
    const gi = info();
    if (!gi || !ctx.inRun) return;
    const w = gi.wave || 0;
    if (sceneOK()) {
      try {
        const wv = SCENE.currentBattle?.waveIndex;
        if (wv && wv !== ctx.loggedWave) {
          ctx.loggedWave = wv;
          try { dexCheck(); } catch (e) { console.warn(e); }
          const b = SCENE.currentBattle;
          const en = SCENE.getEnemyParty().map(pkDesc).join(", ");
          const kind = b.trainer ? `treinador ${b.trainer.config?.name || b.trainer.name || ""}` : (b.battleType === 3 ? "encontro misterioso" : "selvagem");
          ctx.lastTeam = SCENE.getPlayerParty().map(pkDesc).join(", ");
          ctx.lastKind = kind; ctx.lastBoss = SCENE.getEnemyParty().some(p => p.isBoss && p.isBoss());
          try {
            const ep = SCENE.getEnemyParty().filter(p => p && p.level > 0), pp = SCENE.getPlayerParty().filter(p => !p.isFainted());
            // v0.23 (relatório de morte): evento sem inimigo não zera o nível do inimigo; guarda dinheiro e estado do time no começo da onda
            if (ep.length) ctx.lvGap = { me: Math.round(pp.reduce((a, p) => a + p.level, 0) / Math.max(1, pp.length)), en: Math.round(ep.reduce((a, p) => a + p.level, 0) / ep.length) };
            const all = SCENE.getPlayerParty();
            ctx.waveStart = { w: wv, money: SCENE.money || 0, down: all.filter(p => p.isFainted()).length, hp: all.reduce((a, p) => a + p.hp, 0) / Math.max(1, all.reduce((a, p) => a + p.getMaxHp(), 0)) };
          } catch {}
          if (wv === 1 || !ctx.runFaints) ctx.runFaints = [];
          log(`Onda ${wv} (${kind}${b.double ? ", dupla" : ""}) | Inimigos: ${en || "-"} | Time: ${ctx.lastTeam} | ₽${SCENE.money}`);
        }
        const en = SCENE.getEnemyField().filter(x => x && !x.isFainted());
        if (en.length) ctx.lastEnemy = en.map(pkDesc).join(", ");
        // quem desmaiou desde a última olhada, e quem estava em campo do outro lado (pro resumo das mortes)
        try {
          ctx.aliveIds = ctx.aliveIds || new Set();
          const nowAlive = new Set();
          for (const p of SCENE.getPlayerParty()) {
            if (!p.isFainted()) nowAlive.add(p.id);
            else if (ctx.aliveIds.has(p.id)) (ctx.runFaints = ctx.runFaints || []).push({ wave: SCENE.currentBattle?.waveIndex || 0, mon: p.name, by: en.map(x => x.name).join("+") || "?" });
          }
          ctx.aliveIds = nowAlive;
        } catch {}
        ctx.lastTeam = SCENE.getPlayerParty().map(pkDesc).join(", ");
      } catch {}
    }
    if (ctx.lastWave && w > ctx.lastWave && w - ctx.lastWave <= 5) {
      const diff = w - ctx.lastWave;
      S.waves += diff;
      const prev = ctx.lastInfo;
      const lead = prev?.party?.[0];
      if (isTarget(lead) && lead.currentHP > 0) {
        const mult = CONFIG.modoDeJogo === "classico" ? 3 : 1;
        S.friendship += 3 * mult * diff;
      }
      if (CONFIG.modoDeJogo === "infinito") {
        for (let x = ctx.lastWave; x < w; x++) {
          if (x > 0 && x % 50 === 0) {
            if (x % 250 === 0) S.vouchersPremium++; else S.vouchersPlus++;
            log(`Voucher ganho na onda ${x}!`);
          }
        }
      }
      if (w > S.bestWave) S.bestWave = w;
      persist();
      ctx.lastProgress = Date.now();
    }
    if (w > 0) { ctx.lastWave = w; ctx.lastInfo = JSON.parse(JSON.stringify(gi)); }   // fim de jogo zera a onda antes do título
  }


  // ---------------- v0.22: montar o time sozinho + gastar doces ----------------
  // Tabela tirada do código do jogo: inicial -> [BST da evolução final, tipos finais, maior ataque, velocidade]
  const STARTER_EVO = {"1":[525,[11,3],100,80],"4":[534,[9,2],109,100],"7":[530,[10],85,78],"10":[395,[6,2],90,70],"13":[395,[6,3],90,75],"16":[479,[0,2],80,101],"19":[413,[0],81,97],"21":[442,[0,2],90,100],"23":[448,[3],95,80],"27":[450,[4],100,65],"29":[505,[3,4],92,76],"32":[505,[3,4],102,85],"37":[505,[9],81,100],"41":[535,[3,2],90,130],"43":[490,[11,3],110,50],"46":[405,[6,11],95,30],"48":[450,[6,3],90,90],"50":[425,[4],100,120],"52":[440,[0],70,115],"54":[500,[10],95,85],"56":[535,[1,7],115,90],"58":[555,[9],110,95],"60":[510,[10,1],95,70],"63":[500,[13],135,120],"66":[505,[1],130,55],"69":[490,[11,3],105,70],"72":[515,[10,3],80,100],"74":[495,[5,4],120,45],"77":[500,[9],100,105],"79":[490,[10,13],100,30],"81":[535,[12,8],130,60],"83":[377,[0,2],90,60],"84":[470,[0,2],110,110],"86":[475,[10,14],70,70],"88":[500,[3],105,50],"90":[525,[10,14],95,70],"92":[500,[7,3],130,110],"95":[510,[8,4],85,30],"96":[483,[13],73,67],"98":[475,[10],130,75],"100":[490,[12],80,150],"102":[530,[11,15],125,45],"104":[425,[9,7],80,45],"108":[515,[0],85,50],"109":[490,[3,17],90,60],"111":[535,[4,5],140,40],"114":[535,[11],110,50],"115":[490,[0],95,90],"116":[540,[10,15],95,85],"118":[450,[10],92,68],"120":[520,[10,13],100,115],"123":[500,[6,2],110,105],"127":[500,[6],125,85],"128":[490,[0],100,110],"129":[540,[10,2],125,81],"131":[535,[10,14],85,60],"132":[288,[0],48,48],"133":[525,[17],110,60],"137":[535,[0],135,90],"138":[495,[5,10],115,55],"140":[495,[5,10],115,80],"142":[515,[5,2],105,130],"144":[580,[14,2],95,85],"145":[580,[12,2],125,100],"146":[580,[9,2],125,90],"147":[600,[15,2],134,80],"150":[680,[13],154,130],"151":[600,[13],100,100],"152":[525,[11],83,80],"155":[534,[9,7],119,95],"158":[530,[10],105,78],"161":[415,[0],76,90],"163":[452,[0,2],86,70],"165":[390,[6,2],55,85],"167":[400,[6,3],90,40],"170":[460,[10,12],76,67],"172":[485,[12,13],95,110],"173":[483,[17],95,60],"174":[435,[0,17],85,45],"175":[545,[17,2],120,80],"177":[470,[13,2],95,95],"179":[510,[12],115,55],"187":[460,[11,2],55,110],"190":[482,[0],100,115],"191":[425,[11],105,30],"193":[515,[6,2],116,95],"194":[430,[10,4],85,35],"198":[505,[16,2],125,71],"200":[495,[7],105,105],"201":[336,[13],72,48],"203":[520,[0,13],110,60],"204":[465,[6,8],90,40],"206":[520,[0],100,55],"207":[510,[4,2],95,95],"209":[450,[17],120,45],"211":[440,[10,3],95,85],"213":[505,[6,5],10,5],"214":[500,[6,1],125,85],"215":[510,[16,14],120,125],"216":[550,[4,0],140,50],"218":[430,[9,5],90,30],"220":[530,[14,4],130,80],"222":[410,[10,5],65,35],"223":[480,[10],105,45],"225":[330,[14,2],65,75],"227":[465,[8,2],80,70],"228":[500,[16,9],110,95],"231":[500,[4],120,50],"234":[525,[0,13],105,65],"235":[250,[0],20,75],"236":[455,[1],120,87],"238":[455,[14,13],115,95],"239":[540,[12],123,95],"240":[540,[9],125,83],"241":[490,[0],80,100],"243":[580,[12],115,115],"244":[580,[9],115,100],"245":[580,[10],90,85],"246":[600,[5,16],134,61],"249":[680,[13,2],90,110],"250":[680,[9,2],130,90],"251":[600,[13,11],100,100],"252":[530,[11],105,120],"255":[530,[9,1],120,80],"258":[535,[10,4],110,60],"261":[420,[16],90,70],"263":[420,[0],70,100],"265":[395,[6,2],100,65],"270":[480,[10,11],90,70],"273":[480,[11,16],100,80],"276":[455,[0,2],85,125],"278":[440,[10,2],95,65],"280":[518,[13,17],125,80],"283":[454,[6,2],100,80],"285":[460,[11,1],130,70],"287":[670,[0],160,100],"290":[456,[6,2],90,160],"293":[490,[0],91,68],"296":[474,[1],120,50],"298":[420,[10,17],60,50],"299":[525,[5,8],75,40],"300":[400,[0],65,90],"302":[380,[16,7],75,50],"303":[380,[8,17],85,50],"304":[530,[8,5],110,50],"307":[410,[1,13],60,80],"309":[475,[12],105,105],"311":[405,[12],85,95],"312":[405,[12],75,95],"313":[430,[6],73,85],"314":[430,[6],73,85],"316":[467,[3],73,55],"318":[460,[10,16],120,95],"320":[500,[10],90,60],"322":[460,[9,4],105,40],"324":[470,[9],85,20],"325":[470,[13],90,80],"327":[360,[0],60,60],"328":[520,[4,15],100,100],"331":[475,[11,16],115,55],"333":[490,[15,2],70,80],"335":[458,[0],115,90],"336":[458,[3],100,65],"337":[460,[5,13],95,70],"338":[460,[5,13],95,70],"339":[468,[10,4],78,60],"341":[468,[10,16],120,55],"343":[500,[4,13],70,75],"345":[495,[5,11],81,43],"347":[495,[5,6],125,45],"349":[540,[10],100,81],"351":[420,[0],70,70],"352":[440,[0],90,40],"353":[455,[7],115,65],"355":[525,[7],100,45],"357":[460,[11,2],72,51],"359":[465,[16],130,75],"360":[405,[13],33,33],"361":[480,[14],80,80],"363":[530,[14,10],95,65],"366":[485,[10],104,52],"369":[485,[10,5],90,55],"370":[330,[10],40,97],"371":[600,[15,2],135,100],"374":[600,[8,13],135,70],"377":[580,[5],100,50],"378":[580,[14],100,50],"379":[580,[8],75,50],"380":[600,[15,13],110,110],"381":[600,[15,13],130,110],"382":[670,[10],150,90],"383":[670,[4],150,90],"384":[680,[15,2],150,95],"385":[600,[8,13],100,100],"386":[600,[13],150,150],"387":[525,[11,4],109,56],"390":[534,[9,1],104,108],"393":[530,[10,8],111,60],"396":[485,[0,2],120,100],"399":[410,[0,10],85,71],"401":[384,[6],85,65],"403":[523,[12],120,70],"406":[515,[11,3],125,90],"408":[495,[5],165,58],"410":[495,[5,8],52,30],"412":[424,[6,2],94,66],"415":[474,[6,2],80,40],"417":[405,[12],45,95],"418":[495,[10],105,115],"420":[450,[11],87,85],"422":[475,[10,4],92,39],"425":[498,[7,2],90,80],"427":[480,[0],76,105],"431":[452,[0],82,112],"433":[455,[13],95,65],"434":[479,[3,16],93,84],"436":[500,[8,13],89,33],"438":[410,[5],100,30],"439":[520,[14,13],110,70],"440":[540,[0],75,55],"441":[411,[0,2],92,91],"442":[485,[7,16],92,35],"443":[600,[15,4],130,102],"446":[540,[0],110,30],"447":[525,[1,8],115,90],"449":[525,[4],112,47],"451":[500,[3,16],90,95],"453":[490,[3,1],106,85],"455":[454,[11],100,46],"456":[460,[10],69,91],"458":[485,[10,2],80,70],"459":[494,[11,14],92,60],"479":[440,[12,7],95,91],"480":[580,[13],75,95],"481":[580,[13],105,80],"482":[580,[13],125,115],"483":[680,[8,15],150,90],"484":[680,[10,15],150,100],"485":[600,[9,8],130,77],"486":[670,[0],160,100],"487":[680,[7,15],100,90],"488":[580,[13],75,85],"489":[480,[10],80,80],"490":[600,[10],100,100],"491":[600,[16],135,125],"492":[600,[11],100,100],"493":[720,[0],120,120],"494":[600,[13,9],100,100],"495":[528,[11],75,113],"498":[528,[9,1],123,65],"501":[528,[10,16],108,85],"504":[420,[0],85,77],"506":[500,[0],110,80],"509":[446,[16],88,106],"511":[498,[11],98,101],"513":[498,[9],98,101],"515":[498,[10],98,101],"517":[487,[13],107,29],"519":[488,[0,2],115,93],"522":[497,[12],100,116],"524":[515,[5],135,25],"527":[425,[13,2],77,114],"529":[508,[4,8],135,88],"531":[445,[0],60,50],"532":[505,[1],140,45],"535":[509,[10,4],95,74],"538":[465,[1],100,45],"539":[465,[1],125,85],"540":[500,[6,11],103,92],"543":[485,[6,3],100,112],"546":[480,[11,17],77,116],"548":[480,[11,1],105,105],"550":[460,[10],92,98],"551":[519,[4,16],117,92],"554":[480,[9],140,95],"556":[461,[11],106,60],"557":[485,[6,5],105,45],"559":[488,[16,1],90,58],"561":[490,[13,2],103,97],"562":[483,[7],95,30],"564":[495,[10,5],108,32],"566":[567,[5,2],140,110],"568":[474,[3],95,75],"570":[510,[16],120,105],"572":[470,[0],95,115],"574":[490,[13],95,65],"577":[490,[13],125,30],"580":[473,[10,2],87,98],"582":[535,[14],110,79],"585":[475,[0,11],100,95],"587":[428,[12,2],75,103],"588":[495,[6,8],135,20],"590":[464,[11,3],85,30],"592":[480,[10,7],85,60],"594":[470,[10],75,65],"595":[472,[6,12],97,108],"597":[489,[11,8],94,20],"599":[520,[8],100,90],"602":[515,[12],115,50],"605":[485,[13],125,40],"607":[520,[7,9],145,80],"610":[540,[15],147,97],"613":[505,[14],130,50],"615":[515,[14],95,105],"616":[495,[6],100,145],"618":[471,[4,12],81,32],"619":[510,[1],125,105],"621":[485,[15],120,48],"622":[483,[4,7],124,55],"624":[550,[16,8],135,50],"626":[490,[0],110,55],"627":[510,[13,2],112,65],"629":[510,[16,2],65,80],"631":[484,[9],105,65],"632":[484,[6,8],109,109],"633":[600,[16,15],125,98],"636":[550,[6,9],135,100],"638":[580,[8,1],90,108],"639":[580,[5,1],129,108],"640":[580,[11,1],90,108],"641":[580,[2],125,111],"642":[580,[12,2],125,111],"643":[680,[15,9],150,90],"644":[680,[15,12],150,90],"645":[600,[4,2],125,101],"646":[660,[15,14],130,95],"647":[580,[10,1],129,108],"648":[600,[0,13],128,90],"649":[600,[6,8],120,99],"650":[530,[11,1],107,64],"653":[534,[9,13],114,104],"656":[530,[10,16],103,122],"659":[423,[0,4],56,78],"661":[499,[9,2],81,126],"664":[411,[6,2],90,89],"667":[507,[9,0],109,106],"669":[552,[17],112,75],"672":[531,[11],100,68],"674":[495,[1,16],124,58],"676":[472,[0],80,102],"677":[466,[13],83,104],"679":[500,[8,7],50,60],"682":[462,[17],99,29],"684":[480,[17],85,72],"686":[482,[16,13],92,73],"688":[500,[5,10],105,68],"690":[494,[3,15],97,44],"692":[500,[10],120,59],"694":[481,[12,0],109,109],"696":[521,[5,15],121,71],"698":[521,[5,14],99,58],"701":[500,[1,2],92,118],"702":[431,[12,17],81,101],"703":[500,[5,17],50,50],"704":[600,[8,15],110,60],"707":[470,[8,17],80,75],"708":[474,[7,11],110,56],"710":[494,[7,11],90,84],"712":[514,[14,5],127,38],"714":[535,[2,15],97,123],"716":[680,[17],131,99],"717":[680,[16,2],131,99],"718":[600,[15,4],100,95],"719":[600,[5,17],100,50],"720":[600,[13,7],150,70],"721":[600,[9,10],130,70],"2670":[551,[17],125,92],"722":[530,[11,1],112,60],"725":[530,[9,16],115,60],"728":[530,[10,17],126,60],"731":[485,[0,2],120,60],"734":[418,[0],110,45],"736":[500,[6,12],145,43],"739":[478,[1,14],132,43],"741":[476,[9,2],98,93],"742":[464,[6,17],95,124],"744":[487,[5],115,112],"746":[175,[10],25,40],"747":[495,[3,10],63,35],"749":[500,[4],125,35],"751":[454,[10,6],70,42],"753":[480,[11],105,45],"755":[405,[11,17],90,30],"757":[480,[3,9],111,117],"759":[500,[0,1],125,60],"761":[510,[11],120,72],"764":[485,[17],82,100],"765":[490,[0,13],90,60],"766":[490,[1],120,80],"767":[530,[6,10],125,40],"769":[480,[7,4],100,35],"771":[410,[10],60,5],"772":[570,[0],95,95],"774":[440,[5,2],60,60],"775":[480,[0],115,65],"776":[485,[9,15],91,36],"777":[435,[12,8],98,96],"778":[476,[7,17],90,96],"779":[475,[10,13],105,92],"780":[485,[0,15],135,36],"781":[517,[7,11],131,40],"782":[600,[15,1],110,85],"785":[570,[12,17],115,130],"786":[570,[13,17],130,95],"787":[570,[11,17],130,75],"788":[570,[10,17],95,85],"789":[680,[13,8],137,97],"793":[570,[5,3],127,103],"794":[570,[6,1],139,79],"795":[570,[6,1],137,151],"796":[570,[12],173,83],"797":[570,[8,2],107,61],"798":[570,[11,8],181,109],"799":[570,[16,15],101,43],"800":[600,[13],127,79],"801":[600,[8,17],130,65],"802":[600,[1,7],125,125],"803":[540,[3,15],127,121],"805":[570,[5,8],131,13],"806":[570,[9,7],151,107],"807":[600,[12],112,143],"808":[600,[8],143,34],"2019":[413,[16,0],71,77],"2027":[450,[14,8],100,65],"2037":[505,[14,17],81,109],"2050":[425,[4,8],100,110],"2052":[440,[16],75,115],"2074":[495,[5,12],120,45],"2088":[500,[3,16],105,50],"2658":[530,[10,16],103,122],"810":[530,[11],125,85],"813":[530,[9],116,119],"816":[530,[10],125,120],"819":[460,[0],95,20],"821":[495,[2,8],87,67],"824":[505,[6,13],80,90],"827":[455,[16],87,90],"829":[460,[11],80,60],"831":[490,[0],80,88],"833":[485,[10,5],115,74],"835":[490,[12],90,121],"837":[510,[5,9],80,30],"840":[540,[11,15],120,44],"843":[510,[4],107,71],"845":[475,[2,10],85,85],"846":[490,[10],123,136],"848":[502,[12,3],114,75],"850":[525,[9,6],115,65],"852":[480,[1],118,42],"854":[508,[7],134,70],"856":[510,[13,17],136,29],"859":[510,[16,17],120,60],"868":[495,[17],110,64],"870":[470,[1],100,75],"871":[435,[12],101,15],"872":[475,[14,6],125,65],"874":[470,[5],125,70],"875":[470,[14],80,50],"876":[475,[13,0],105,95],"877":[436,[12,16],95,97],"878":[500,[8],130,30],"880":[505,[12,15],100,75],"881":[505,[12,14],100,55],"882":[505,[10,15],90,75],"883":[505,[10,14],90,55],"884":[600,[8,15],125,85],"885":[600,[15,7],120,142],"888":[660,[17],120,138],"889":[660,[1],120,138],"890":[690,[3,15],145,130],"891":[550,[1,16],130,97],"893":[600,[16,11],120,105],"894":[580,[12],100,200],"895":[580,[15],100,80],"896":[580,[14],145,30],"897":[580,[7],145,130],"898":[500,[13,11],80,80],"905":[580,[17,2],135,106],"4052":[440,[8],110,50],"4077":[500,[13,17],100,105],"4079":[490,[3,13],100,30],"4083":[507,[1],135,65],"4144":[580,[13,2],125,95],"4145":[580,[1,2],125,100],"4146":[580,[16,2],100,90],"4222":[510,[7],145,30],"4263":[520,[16,0],90,95],"4554":[480,[14],140,95],"4562":[483,[4,7],95,30],"4618":[471,[4,8],81,32],"6058":[555,[9,5],115,90],"6100":[490,[12,11],80,150],"6211":[510,[16,3],115,85],"6215":[510,[1,3],130,120],"6550":[530,[10,7],112,78],"6570":[510,[0,7],125,110],"906":[530,[11,16],110,123],"909":[530,[9,7],110,66],"912":[530,[10,1],120,85],"915":[489,[0],100,65],"917":[404,[6],79,35],"919":[450,[6,16],102,92],"921":[490,[12,1],115,105],"924":[470,[0],75,111],"926":[477,[17],80,95],"928":[510,[11,0],125,39],"931":[417,[0,2],96,92],"932":[500,[5],100,35],"935":[525,[9,13],125,75],"938":[495,[12],103,45],"940":[490,[12,2],105,125],"942":[505,[16],120,85],"944":[485,[3,0],95,110],"946":[480,[11,7],115,90],"948":[515,[4,11],80,100],"950":[450,[5],100,75],"951":[486,[11,9],108,75],"953":[470,[6,13],115,45],"955":[481,[13],101,105],"957":[506,[17,8],75,94],"960":[425,[10],100,120],"962":[485,[2,16],103,82],"963":[457,[10],70,100],"965":[500,[8,3],119,90],"967":[501,[15,0],95,121],"968":[480,[8],85,65],"969":[525,[5,3],130,86],"971":[488,[7],101,68],"973":[500,[2,1],115,90],"974":[521,[14],113,73],"976":[478,[10,13],102,70],"977":[530,[10],100,35],"978":[475,[15,10],120,82],"984":[570,[4,1],131,87],"985":[570,[17,13],65,111],"986":[570,[11,16],127,55],"987":[570,[7,17],135,135],"988":[570,[6,1],135,81],"989":[570,[12,4],121,101],"990":[570,[4,8],112,106],"991":[570,[14,10],124,136],"992":[570,[1,12],140,50],"993":[570,[16,2],122,108],"994":[570,[9,3],140,110],"995":[570,[5,12],134,72],"996":[600,[15,14],145,87],"999":[550,[8,7],133,84],"1001":[570,[16,11],95,70],"1002":[570,[16,14],120,135],"1003":[570,[16,4],110,45],"1004":[570,[16,9],135,100],"1005":[590,[15,16],139,119],"1006":[590,[17,1],130,116],"1007":[670,[1,15],135,135],"1008":[670,[12,15],135,135],"1009":[590,[10,15],125,109],"1010":[590,[11,13],130,104],"1012":[508,[11,7],121,70],"1014":[555,[3,1],128,80],"1015":[555,[3,13],130,106],"1016":[555,[3,17],91,99],"1017":[550,[11],120,110],"1020":[590,[9,15],115,91],"1021":[590,[12,15],137,75],"1022":[590,[5,13],120,124],"1023":[590,[8,13],122,98],"1024":[450,[0],65,60],"1025":[600,[3,7],88,88],"8128":[490,[1],110,100],"8194":[430,[3,4],75,20],"8901":[555,[4,0],135,52]};
  // custo em doces por custo do inicial (1..10): passiva, redução 1, redução 2, ovo
  const CANDY_COST = [[40,25,60,20],[40,25,60,20],[35,20,50,15],[30,15,40,12],[25,12,35,10],[20,10,30,8],[15,8,20,7],[10,5,15,6],[10,5,15,6],[10,5,15,5]];
  const autoTeamOn = () => load("autoTeam", true);
  function baseCost(id) { try { return SCENE.gameData.getSpeciesStarterValue(id, 0); } catch { return 0; } }
  // Seleciona um inicial na grade (cursor + rolagem), como se tivesse andado com as setas
  function selectStarter(h, id) {
    const list = h.filteredStarterIds || [];
    const idx = list.indexOf(id);
    if (idx < 0) return false;
    const rows = Math.ceil(list.length / 9);
    h.scrollCursor = Math.max(0, Math.min(Math.floor(idx / 9), rows - 9));
    try { h.updateScroll(); } catch {}
    h.setCursor(idx - h.scrollCursor * 9);
    return h.lastStarterId === id;
  }
  // Escolhe uma opção do menu aberto chamando a mesma função que a tecla chamaria.
  // keepOpen: a opção abre outro menu (ex.: "Usar doces"), então não fecha nada depois.
  // prev: lista de opções do menu anterior, para esperar o menu novo aparecer.
  let lastOpts = null;
  async function optionHandler(pickIndex, keepOpen = false, prev = null) {
    const t0 = Date.now();
    let oh, opts;
    while (Date.now() - t0 < 3000) {
      oh = SCENE.ui.getHandler(); opts = oh?.config?.options;
      if (getMode() === "OPTION_SELECT" && Array.isArray(opts) && opts.length && opts !== prev) break;
      await sleep(100);
    }
    if (getMode() !== "OPTION_SELECT" || !Array.isArray(opts) || opts === prev) return false;
    lastOpts = opts;
    const i = typeof pickIndex === "function" ? pickIndex(opts) : pickIndex;
    let ok = false;
    try { ok = !!opts[i]?.handler?.(); } catch (e) { console.warn(e); }
    await sleep(500);
    if (!keepOpen && getMode() === "OPTION_SELECT" && SCENE.ui.getHandler()?.config?.options === opts) {
      try { opts[opts.length - 1].handler(); } catch {} await sleep(400);
    }
    return ok;
  }
  // Doces (Leo, 14/12): passiva > redução de custo até o máximo > ovos
  async function spendCandies(h, firstIds) {
    const gd = SCENE.gameData;
    const owned = (h.filteredStarterIds || []).filter(id => gd.dexData[id]?.caughtAttr && gd.starterData[id]);
    // v0.24.17: depois do time, os caros e fortes primeiro (redução de custo abre espaço pra eles nas próximas runs)
    const pw = id => { const t = STARTER_EVO[id]; return t ? t[0] + baseCost(id) * 20 : 0; };
    const order = [...new Set(firstIds.concat(owned.slice().sort((a, b) => pw(b) - pw(a))))];
    let ops = 0;
    for (const id of order) {
      if (ops >= 40 || !S.running) break;
      const sd = gd.starterData[id]; if (!sd) continue;
      const c = CANDY_COST[Math.max(1, Math.min(10, baseCost(id))) - 1];
      for (let guard = 0; guard < 6 && ops < 40; guard++) {
        const passiveLocked = !(sd.passiveAttr & 1);                 // PassiveAttr.UNLOCKED = 1, ENABLED = 2
        const vr = sd.valueReduction || 0;
        // o menu de doces lista: [passiva, se travada] [redução, se < 2] ovo, cancelar
        let what, cost, idx;
        const redFirst = baseCost(id) >= 6 && vr < 2;                  // caro: baixar o custo vale mais que a passiva
        if (passiveLocked && !redFirst) { what = "passiva"; cost = c[0]; idx = 0; }
        else if (vr < 2) { what = `redução de custo ${vr + 1}`; cost = c[1 + vr]; idx = passiveLocked ? 1 : 0; }
        else { what = "ovo"; cost = c[3]; idx = 0; if ((gd.eggs?.length || 0) >= 95) break; }
        if ((sd.candyCount || 0) < cost) break;
        if (!selectStarter(h, id)) break;
        const before = sd.candyCount;
        try { h.openPokemonMenu(); } catch (e) { console.warn(e); break; }
        await optionHandler(opts => opts.length - 2, true);           // "Usar doces" (penúltima)
        // confere o rótulo ("×20 ...") antes de comprar; se não bater, cancela
        const ok = await optionHandler(opts => (String(opts[idx]?.label || "").startsWith(`×${cost} `) ? idx : -1), false, lastOpts);
        await waitMode(m => m === "STARTER_SELECT", 3000);
        const nsd = gd.starterData[id];
        if (!ok || (nsd.candyCount ?? before) >= before) { log(`Doces: não consegui comprar ${what} de ${SCENE.gameData && h.starterContainers?.[h.cursor]?.species?.name || id}.`); break; }
        ops++;
        log(`Doces: ${what} de ${h.starterContainers?.[h.cursor]?.species?.name || id} (×${cost}, sobram ${nsd.candyCount}).`);
        await sleep(300);
      }
    }
    if (ops) log(`Doces: ${ops} compra(s) feita(s).`);
  }
  // Escolhe o melhor time que cabe nos pontos: poucos e fortes, tipos que se completam
  // v0.24 (log 12, 17/12): o time sorteado com Dreepy/Deino/Larvitar/Gible (fortes só no fim) morreu nas ondas 30 e 40
  // com o time 2-3 níveis abaixo. Atributos base no nível 20 e 35 (estágio de evolução alcançado), gerado por gen_grow.py.
  const STARTER_GROW = {"1":[405,525],"4":[405,405],"7":[405,405],"10":[395,395],"13":[395,395],"16":[349,349],"19":[413,413],"21":[442,442],"23":[288,448],"27":[300,450],"29":[435,435],"32":[435,435],"37":[402,402],"41":[245,535],"43":[320,442],"46":[285,405],"48":[305,450],"50":[265,425],"52":[290,440],"54":[320,500],"56":[305,535],"58":[452,452],"60":[300,447],"63":[450,450],"66":[305,455],"69":[300,440],"72":[335,515],"74":[300,442],"77":[410,410],"79":[402,402],"81":[325,500],"83":[377,377],"84":[310,470],"86":[325,475],"88":[325,325],"90":[415,415],"92":[310,452],"95":[447,447],"96":[328,483],"98":[325,475],"100":[330,490],"102":[427,427],"104":[320,425],"108":[385,515],"109":[340,490],"111":[345,345],"114":[435,535],"115":[490,490],"116":[295,490],"118":[320,450],"120":[430,430],"123":[500,500],"127":[500,500],"128":[490,490],"129":[540,540],"131":[535,535],"132":[288,288],"133":[525,525],"137":[465,465],"138":[355,355],"140":[355,355],"142":[515,515],"144":[580,580],"145":[580,580],"146":[580,580],"147":[300,420],"150":[680,680],"151":[600,600],"152":[405,525],"155":[405,405],"158":[405,530],"161":[415,415],"163":[452,452],"165":[390,390],"167":[250,400],"170":[330,460],"172":[402,402],"173":[403,403],"174":[352,352],"175":[475,475],"177":[320,470],"179":[365,510],"187":[340,460],"190":[360,482],"191":[302,302],"193":[390,515],"194":[430,430],"198":[455,455],"200":[465,465],"201":[336,336],"203":[455,520],"204":[290,465],"206":[415,520],"207":[470,470],"209":[300,450],"211":[440,440],"213":[505,505],"214":[500,500],"215":[470,470],"216":[330,525],"218":[250,250],"220":[250,530],"222":[410,410],"223":[300,480],"225":[330,330],"227":[465,465],"228":[330,500],"231":[330,500],"234":[465,525],"235":[250,250],"236":[455,455],"238":[305,455],"239":[360,515],"240":[365,517],"241":[490,490],"243":[580,580],"244":[580,580],"245":[580,580],"246":[300,410],"249":[680,680],"250":[680,680],"251":[600,600],"252":[405,405],"255":[405,405],"258":[405,405],"261":[420,420],"263":[420,420],"265":[395,395],"270":[410,410],"273":[410,410],"276":[270,455],"278":[270,440],"280":[398,518],"283":[269,454],"285":[295,460],"287":[440,440],"290":[456,456],"293":[360,360],"296":[237,474],"298":[420,420],"299":[450,450],"300":[330,330],"302":[380,380],"303":[380,380],"304":[330,430],"307":[280,280],"309":[295,475],"311":[405,405],"312":[405,405],"313":[430,430],"314":[430,430],"316":[302,467],"318":[305,460],"320":[400,400],"322":[305,460],"324":[470,470],"325":[330,470],"327":[360,360],"328":[290,340],"331":[335,475],"333":[310,490],"335":[458,458],"336":[458,458],"337":[460,460],"338":[460,460],"339":[288,468],"341":[308,468],"343":[300,300],"345":[355,355],"347":[355,355],"349":[370,370],"351":[420,420],"352":[440,440],"353":[295,295],"355":[295,295],"357":[460,460],"359":[465,465],"360":[405,405],"361":[390,390],"363":[290,410],"366":[415,415],"369":[485,485],"370":[330,330],"371":[300,420],"374":[420,420],"377":[580,580],"378":[580,580],"379":[580,580],"380":[600,600],"381":[600,600],"382":[670,670],"383":[670,670],"384":[680,680],"385":[600,600],"386":[600,600],"387":[405,525],"390":[405,405],"393":[405,405],"396":[340,485],"399":[410,410],"401":[384,384],"403":[363,523],"406":[457,457],"408":[350,495],"410":[350,495],"412":[424,424],"415":[244,474],"417":[405,405],"418":[330,495],"420":[275,450],"422":[325,475],"425":[348,498],"427":[480,480],"431":[310,310],"433":[455,455],"434":[329,479],"436":[300,500],"438":[410,410],"439":[460,460],"440":[380,380],"441":[411,411],"442":[485,485],"443":[300,410],"446":[540,540],"447":[525,525],"449":[330,525],"451":[330,330],"453":[300,300],"455":[454,454],"456":[330,460],"458":[345,485],"459":[334,334],"479":[440,440],"480":[580,580],"481":[580,580],"482":[580,580],"483":[680,680],"484":[680,680],"485":[600,600],"486":[670,670],"487":[680,680],"488":[580,580],"489":[480,480],"490":[600,600],"491":[600,600],"492":[600,600],"493":[720,720],"494":[600,600],"495":[413,413],"498":[418,418],"501":[413,413],"504":[420,420],"506":[370,500],"509":[446,446],"511":[407,407],"513":[407,407],"515":[407,407],"517":[389,389],"519":[264,488],"522":[295,497],"524":[280,452],"527":[425,425],"529":[328,508],"531":[445,445],"532":[305,455],"535":[294,384],"538":[465,465],"539":[465,465],"540":[500,500],"543":[260,485],"546":[380,380],"548":[380,380],"550":[460,460],"551":[292,351],"554":[315,480],"556":[461,461],"557":[325,485],"559":[348,348],"561":[490,490],"562":[303,483],"564":[355,355],"566":[401,401],"568":[329,329],"570":[330,510],"572":[385,385],"574":[290,390],"577":[290,370],"580":[305,473],"582":[305,395],"585":[335,475],"587":[428,428],"588":[405,405],"590":[294,294],"592":[335,335],"594":[470,470],"595":[319,319],"597":[305,305],"599":[300,300],"602":[275,275],"605":[335,335],"607":[275,275],"610":[320,320],"613":[305,305],"615":[515,515],"616":[400,400],"618":[471,471],"619":[350,350],"621":[485,485],"622":[303,303],"624":[340,340],"626":[490,490],"627":[350,350],"629":[370,370],"631":[484,484],"632":[484,484],"633":[300,300],"636":[360,360],"638":[580,580],"639":[580,580],"640":[580,580],"641":[580,580],"642":[580,580],"643":[680,680],"644":[680,680],"645":[600,600],"646":[660,660],"647":[580,580],"648":[600,600],"649":[600,600],"650":[405,405],"653":[409,409],"656":[405,405],"659":[423,423],"661":[382,499],"664":[411,411],"667":[369,507],"669":[461,461],"672":[350,531],"674":[348,495],"676":[472,472],"677":[355,466],"679":[325,474],"682":[401,401],"684":[410,410],"686":[288,482],"688":[306,306],"690":[320,320],"692":[330,330],"694":[385,385],"696":[362,362],"698":[362,362],"701":[500,500],"702":[431,431],"703":[500,500],"704":[300,300],"707":[470,470],"708":[391,391],"710":[414,414],"712":[304,304],"714":[245,245],"716":[680,680],"717":[680,680],"718":[600,600],"719":[600,600],"720":[600,600],"721":[600,600],"2670":[551,551],"722":[420,530],"725":[420,530],"728":[420,530],"731":[355,485],"734":[418,418],"736":[450,450],"739":[408,408],"741":[476,476],"742":[304,464],"744":[280,487],"746":[175,175],"747":[305,305],"749":[385,500],"751":[269,454],"753":[250,480],"755":[285,405],"757":[320,480],"759":[340,500],"761":[290,510],"764":[485,485],"765":[490,490],"766":[490,490],"767":[230,530],"769":[320,320],"771":[410,410],"772":[570,570],"774":[440,440],"775":[480,480],"776":[485,485],"777":[435,435],"778":[476,476],"779":[475,475],"780":[485,485],"781":[517,517],"782":[300,420],"785":[570,570],"786":[570,570],"787":[570,570],"788":[570,570],"789":[400,400],"793":[570,570],"794":[570,570],"795":[570,570],"796":[570,570],"797":[570,570],"798":[570,570],"799":[570,570],"800":[600,600],"801":[600,600],"802":[600,600],"803":[420,540],"805":[570,570],"806":[570,570],"807":[600,600],"808":[300,600],"2019":[413,413],"2027":[375,375],"2037":[402,402],"2050":[265,425],"2052":[440,440],"2074":[300,442],"2088":[325,325],"2658":[530,530],"810":[420,530],"813":[420,530],"816":[420,530],"819":[275,460],"821":[365,365],"824":[335,505],"827":[455,455],"829":[460,460],"831":[270,490],"833":[284,485],"835":[270,490],"837":[410,510],"840":[400,400],"843":[315,315],"845":[475,475],"846":[280,490],"848":[242,502],"850":[305,525],"852":[310,480],"854":[408,408],"856":[265,370],"859":[265,370],"868":[382,382],"870":[470,470],"871":[435,435],"872":[475,475],"874":[470,470],"875":[470,470],"876":[475,475],"877":[436,436],"878":[330,500],"880":[505,505],"881":[505,505],"882":[505,505],"883":[505,505],"884":[567,567],"885":[270,270],"888":[660,660],"889":[660,660],"890":[690,690],"891":[467,467],"893":[600,600],"894":[580,580],"895":[580,580],"896":[580,580],"897":[580,580],"898":[500,500],"905":[580,580],"4052":[290,440],"4077":[410,410],"4079":[402,402],"4083":[377,507],"4144":[580,580],"4145":[580,580],"4146":[580,580],"4222":[410,410],"4263":[420,520],"4554":[397,397],"4562":[303,483],"4618":[471,471],"6058":[452,452],"6100":[410,410],"6211":[440,510],"6215":[470,470],"6550":[460,460],"6570":[330,510],"906":[410,410],"909":[411,411],"912":[410,410],"915":[489,489],"917":[404,404],"919":[210,450],"921":[350,490],"924":[305,470],"926":[312,477],"928":[260,510],"931":[417,417],"932":[280,355],"935":[390,390],"938":[383,383],"940":[280,490],"942":[340,505],"944":[290,485],"946":[275,480],"948":[335,515],"950":[450,450],"951":[395,395],"953":[270,470],"955":[255,481],"957":[297,380],"960":[245,425],"962":[485,485],"963":[315,315],"965":[300,300],"967":[501,501],"968":[480,480],"969":[350,525],"971":[290,488],"973":[500,500],"974":[427,427],"976":[478,478],"977":[530,530],"978":[475,475],"984":[570,570],"985":[570,570],"986":[570,570],"987":[570,570],"988":[570,570],"989":[570,570],"990":[570,570],"991":[570,570],"992":[570,570],"993":[570,570],"994":[570,570],"995":[570,570],"996":[320,423],"999":[550,550],"1001":[570,570],"1002":[570,570],"1003":[570,570],"1004":[570,570],"1005":[590,590],"1006":[590,590],"1007":[670,670],"1008":[670,670],"1009":[590,590],"1010":[590,590],"1012":[408,408],"1014":[555,555],"1015":[555,555],"1016":[555,555],"1017":[550,550],"1020":[590,590],"1021":[590,590],"1022":[590,590],"1023":[590,590],"1024":[450,450],"1025":[600,600],"8128":[490,490],"8194":[430,430],"8901":[555,555]};
  // sorte de um inicial = variante shiny mais alta que temos + 1 (0 se não temos shiny). DexAttr: SHINY 2, variantes 16/32/64.
  function starterVariant(id) {
    try { const ca = BigInt(SCENE.gameData.dexData[id]?.caughtAttr || 0n); if (!(ca & 2n)) return -1;
      return ca & 64n ? 2 : ca & 32n ? 1 : ca & 16n ? 0 : -1; } catch { return -1; }
  }
  function starterLuck(id) { return starterVariant(id) + 1; }
  function planTeam(ids, budget, rnd) {
    const gd = SCENE.gameData;
    const info = id => {
      const t = STARTER_EVO[id]; if (!t) return null;
      let cost = 99; try { cost = gd.getSpeciesStarterValue(id); } catch {}
      const passive = !!(gd.starterData[id]?.passiveAttr & 1);
      const luck = starterLuck(id);
      // habilidade: Truant (Slaking), Slow Start (Regigigas) etc. derrubam o valor; habilidade boa sobe um pouco
      let abM = 1;
      try {
        const ex = STARTER_EXT[id], aa = gd.starterData[id]?.abilityAttr || 1;
        if (ex) { let bv = -99; const ab = ex[1]; const single = !ab[1] || ab[1] === ab[0];
          const unl = [aa & 1, single ? (aa & 2) && !(aa & 1) : aa & 2, aa & 4];
          for (let i = 0; i < 3; i++) if (unl[i] && ab[i]) bv = Math.max(bv, ABILITY_SCORE[ab[i]] || 0);
          if (bv === -99 && ab[0]) bv = ABILITY_SCORE[ab[0]] || 0;
          if (bv > -99) abM = bv < 0 ? Math.max(0.5, 1 + bv * 0.05) : 1 + Math.min(0.15, bv * 0.02); }
      } catch {}
      const f = b => Math.pow(Math.max(0, b - 380), 1.3) / 5;
      const gr = STARTER_GROW[id] || [t[0], t[0]];
      // 60% a forma final, 40% o que ele é no meio do jogo (nível 35): quem só fica forte depois do nível 50 pesa menos
      const pow = (0.6 * f(t[0]) + 0.4 * f(gr[1]) + Math.max(0, t[2] - 100) * 0.4 + Math.max(0, t[3] - 80) * 0.3) * (passive ? 1.06 : 1) * abM * (id === 789 ? 0.5 : 1);   // Cosmog: Cosmoem não ataca e a Flauta Sol/Lua é rara
      // investimento (Leo, 26/12): inicial caro (custo base >= 5) que ainda não teve as 2 reduções ganha doces jogando
      // (amizade) e fica mais barato nas próximas runs. Vale mais quanto mais forte e quanto mais perto da próxima redução.
      let inv = 0;
      try {
        const sd = gd.starterData[id] || {}, bc = baseCost(id), vr = sd.valueReduction || 0;
        if (bc >= 5 && vr < 2) {
          const need = CANDY_COST[Math.min(10, bc) - 1][1 + vr], have = sd.candyCount || 0;
          inv = pow * CONFIG.investirEmCaros * ((2 - vr) / 2) * (0.7 + 0.3 * Math.min(1, have / need));
        }
      } catch {}
      const ex = STARTER_EXT[id], aa = gd.starterData[id]?.abilityAttr || 1, em = gd.starterData[id]?.eggMoves || 0;
      const abs = ex ? ex[1].filter((x, i) => x && (aa & (1 << i))) : [];
      const egg = ex ? ex[3].filter((m, i) => (em & (1 << i)) && STARTER_MOVE[m] && STARTER_MOVE[m][2] !== 2).map(m => STARTER_MOVE[m][1]) : [];
      return { id, cost, pow, types: t[1], bst: t[0], luck, inv, abs, egg, phys: (STARTER_FINAL[id] || [1, 0])[0] >= (STARTER_FINAL[id] || [1, 0])[1] };
    };
    // v0.24.16: os 40 mais fortes + os melhores baratos de cada custo (um lendário de custo 9 precisa de um
    // parceiro de custo 1, e antes o corte nos 45 mais fortes tirava todos os baratos) + os shiny (sorte).
    const okc = ids.map(info).filter(x => x && x.cost <= budget).sort((a, b) => b.pow - a.pow);
    const pick = new Set(okc.slice(0, 40));
    for (let c = 0.25; c <= 4; c = c < 1 ? c * 2 : c + 1) okc.filter(x => x.cost <= c && x.cost > (c <= 1 ? c / 2 : c - 1)).slice(0, 4).forEach(x => pick.add(x));
    okc.filter(x => x.luck > 0).sort((a, b) => (b.luck * CONFIG.sorteNoTimeInicial + b.pow) / Math.max(1, b.cost) - (a.luck * CONFIG.sorteNoTimeInicial + a.pow) / Math.max(1, a.cost)).slice(0, 12).forEach(x => pick.add(x));
    const cands = [...pick].sort((a, b) => b.pow - a.pow);
    // v0.24.16: o mais forte pesa mais (ele carrega as lutas fixas e o Eternatus). Antes [1,1,.6,.3] e dois médios
    // (custo 5+4) sempre batiam um lendário de custo 9 sozinho.
    const W = [1.3, 0.9, 0.55, 0.3];                                // 3º e 4º dividem o EXP
    const score = team => {
      const pows = team.map(x => x.pow).sort((a, b) => b - a);
      let v = pows.reduce((a, p, i) => a + p * (W[i] || 0), 0);
      v += Math.min(14, team.reduce((a, x) => a + x.luck, 0)) * CONFIG.sorteNoTimeInicial;   // sorte = recompensas melhores a run toda
      v += team.reduce((a, x) => a + (x.inv || 0), 0);
      v += 600 * (synergy(team, new Set(team.flatMap(x => x.types.concat(x.egg)))) - 1);       // v0.25: o conjunto, não só cada um
      // v0.25.5: em 104 runs completas no laboratório, times com Fennekin ganharam 26 de 51 e os outros 6 de 53
      if (team.some(x => CONFIG.parceirosProvados.includes(x.id))) v *= 1.3;
      return v;
    };
    let best = null;
    const all = [];
    const rec = (start, team, cost) => {
      if (team.length) { const v = score(team); all.push({ v, team: team.slice() }); if (!best || v > best.v) best = { v, team: team.slice() }; }
      if (team.length >= 4) return;
      for (let i = start; i < cands.length; i++) {
        const x = cands[i]; if (cost + x.cost > budget) continue;
        team.push(x); rec(i + 1, team, cost + x.cost); team.pop();
      }
    };
    rec(0, [], 0);
    // v0.22.6 (Leo, 15/12: "sortear entre os melhores"): sorteia entre os times com nota até 10% abaixo do melhor;
    // quanto mais perto do melhor, mais chance. rnd é fixo na run, então o replanejamento depois dos doces dá o mesmo sorteio.
    if (best && typeof rnd === "number" && CONFIG.variarTime) {
      const floor = best.v * 0.9;
      const pool = all.filter(t => t.v >= floor).sort((a, b) => b.v - a.v).slice(0, 40);
      const w = pool.map(t => t.v - floor + best.v * 0.01);
      const tot = w.reduce((a, b) => a + b, 0);
      let r = rnd * tot;
      for (let i = 0; i < pool.length; i++) { r -= w[i]; if (r <= 0) return { ...pool[i], pool: pool.length, bestV: best.v }; }
    }
    return best;
  }

  // inicial -> [tipos do inicial, habilidades (1, 2, oculta), golpes até o nível 5, golpes de ovo]; golpe -> [poder, tipo, categoria]
  const STARTER_EXT = {"1":[[11,3],[65,0,34],[33,45,22],[202,441,414,738]],"4":[[9],[66,0,94],[10,45,52],[349,177,414,891]],"7":[[10],[67,0,44],[33,39,55],[396,890,659,618]],"10":[[6],[19,0,50],[33,81],[848,852,888,846]],"13":[[6,3],[19,0,50],[40,81],[370,898,454,837]],"16":[[0,2],[51,77,145],[33,45,28,16],[846,411,347,586]],"19":[[0],[50,62,55],[33,39,98],[423,706,424,245]],"21":[[0,2],[51,0,97],[45,64,43],[731,843,14,887]],"23":[[3],[22,61,127],[35,43,40],[438,349,389,880]],"27":[[4],[8,0,146],[10,111,28,40],[369,827,659,910]],"29":[[3],[38,79,55],[10,40,45],[661,236,839,615]],"32":[[3],[38,79,55],[40,43,64],[349,556,898,619]],"37":[[9],[18,0,70],[39,52,50],[585,100,234,294]],"41":[[3,2],[39,0,151],[71,48],[731,827,14,878]],"43":[[11,3],[34,0,50],[71,74,51],[188,552,668,147]],"46":[[6,11],[27,87,6],[10,77,78],[738,532,152,891]],"48":[[6,3],[14,110,50],[33,50,193,48],[188,672,414,500]],"50":[[4],[8,71,159],[10,28,45],[865,14,813,838]],"52":[[0],[53,101,127],[10,45],[531,14,735,541]],"54":[[10],[6,13,33],[10,39,346,55],[524,872,832,733]],"56":[[1],[72,83,128],[10,43,116,154],[409,303,309,748]],"58":[[9],[22,18,154],[43,52,316,336],[716,349,234,221]],"60":[[10],[11,6,33],[55,95,346],[303,847,409,818]],"63":[[13],[28,39,98],[100,149],[396,85,58,540]],"66":[[1],[62,99,80],[43,67,116,117],[409,309,836,90]],"69":[[11,3],[34,0,82],[22],[441,668,489,738]],"72":[[10,3],[29,64,44],[40,55,48],[661,919,733,668]],"74":[[5,4],[69,5,8],[28,33,111,300,201],[394,457,659,504]],"77":[[9],[50,18,49],[33,45,98,39],[838,680,532,837]],"79":[[10,13],[12,20,144],[33,174,45],[730,524,880,832]],"81":[[12,8],[42,5,148],[33,48,84],[570,53,909,58]],"83":[[0,2],[51,39,128],[28,31,64,43],[904,843,529,837]],"84":[[0,2],[50,48,77],[43,45,64,98],[813,136,731,887]],"86":[[10],[47,93,115],[29,45,346,55],[573,730,303,733]],"88":[[3],[1,60,143],[1,139,106],[389,174,898,668]],"90":[[10],[75,92,142],[33,43,55,110],[350,594,573,331]],"92":[[7,3],[26,0,0],[109,122,123,95],[524,396,575,464]],"95":[[5,4],[69,5,133],[20,33,106,174,300],[659,776,489,591]],"96":[[13],[15,108,39],[1,95,96,50],[737,668,855,464]],"98":[[10],[52,75,125],[11,145,300,106],[827,692,904,857]],"100":[[12],[43,9,106],[33,268,84],[417,558,412,879]],"102":[[11,13],[34,0,139],[71,95,140,115],[907,787,257,855]],"104":[[4],[69,31,4],[45,189,39,43],[457,452,425,891]],"108":[[0],[20,12,13],[33,51,122,48],[263,680,339,792]],"109":[[3],[26,256,1],[33,139,123],[503,105,776,919]],"111":[[4,5],[31,69,120],[30,39,28],[659,665,709,457]],"114":[[11],[34,102,144],[20,71,132,79],[717,226,816,738]],"115":[[0],[48,113,39],[4,43,45],[612,885,343,69]],"116":[[10],[33,97,6],[43,55,108],[745,850,801,820]],"118":[[10],[33,41,31],[39,64,346,48],[556,916,349,755]],"120":[[10],[35,30,148],[33,106,55],[813,832,585,733]],"123":[[6,2],[68,101,80],[43,98,410,116],[910,565,480,891]],"127":[[6],[52,104,153],[11,106,116,20],[838,141,462,245]],"128":[[0],[22,83,125],[33,39,526],[583,394,897,878]],"129":[[10],[33,0,155],[150],[812,861,282,620]],"131":[[10,14],[11,75,93],[45,47,55,54],[105,573,503,504]],"132":[[0],[7,0,150],[144],[102,166,118,286]],"133":[[0],[50,91,107],[33,39,45,270,28],[273,748,729,586]],"137":[[0],[36,88,148],[33,160,159],[521,605,53,546]],"138":[[5,10],[33,75,133],[20,110,132,205],[573,202,408,592]],"140":[[5,10],[33,4,133],[10,71,106,88],[845,667,910,152]],"142":[[5,2],[69,46,127],[44,246,48],[457,667,830,620]],"144":[[14,2],[46,0,81],[16,181,54,114],[414,347,694,177]],"145":[[12,2],[46,0,9],[64,84,86],[414,347,730,846]],"146":[[9,2],[46,0,49],[16,52,43],[414,347,831,177]],"147":[[15],[61,0,63],[35,43,239],[692,304,347,462]],"150":[[13],[46,0,127],[50,93,100,149,673,791],[309,585,823,722]],"151":[[13],[28,0,0],[1,93,102,149,382,513,791],[722,585,825,504]],"152":[[11],[65,0,102],[33,45,75],[585,414,74,147]],"155":[[9],[66,0,18],[33,43,52],[908,414,552,879]],"158":[[10],[67,0,125],[10,43,55],[422,349,158,818]],"161":[[0],[50,51,119],[10,45,193,111],[882,252,609,245]],"163":[[0,2],[15,51,110],[45,64,193,33],[850,840,177,586]],"165":[[6,2],[68,48,155],[33,48,4],[676,561,575,147]],"167":[[6,3],[68,15,97],[40,81,132,71],[575,454,380,668]],"170":[[10,12],[10,35,11],[48,55,486],[909,733,819,294]],"172":[[12],[9,0,31],[39,84,589],[585,834,339,813]],"173":[[17],[56,98,132],[1,150,204,227],[347,414,840,849]],"174":[[0,17],[56,172,132],[47,204,574,111,1],[409,788,135,245]],"175":[[17],[55,32,105],[1,45,204,118],[815,730,547,552]],"177":[[13,2],[28,48,156],[43,64],[863,417,585,613]],"179":[[12],[9,0,57],[33,45,86],[53,570,687,294]],"187":[[11,2],[34,102,151],[33,150,39],[731,668,738,147]],"190":[[0],[50,53,92],[10,39,28],[350,480,252,14]],"191":[[11],[34,94,48],[33,71,74,275],[147,483,552,876]],"193":[[6,2],[3,14,119],[16,33,193],[417,414,257,846]],"194":[[10,4],[6,11,109],[39,55,300,240],[815,105,812,865]],"198":[[16,2],[15,105,158],[16,64,310,228],[238,731,882,817]],"200":[[7],[26,0,0],[45,93,149,180],[850,585,396,714]],"201":[[13],[26,0,0],[237],[267,322,246,832]],"203":[[0,13],[39,48,157],[33,45,93,310,316],[832,539,791,586]],"204":[[6],[5,0,142],[33,182],[368,105,141,859]],"206":[[0],[32,50,155],[99,111,189,205,175],[897,900,896,245]],"207":[[4,2],[52,8,17],[40,189,28],[19,141,661,910]],"209":[[17],[22,50,155],[33,39,45,184,204,422,423,424],[263,667,14,245]],"211":[[10,3],[38,33,22],[33,40,55],[839,661,105,755]],"213":[[6,5],[5,82,126],[110,117,132,205,35],[864,747,776,220]],"214":[[6,1],[68,62,153],[33,43,292,31],[350,480,442,799]],"215":[[16,14],[39,51,124],[10,43,269],[827,663,813,370]],"216":[[0],[53,95,118],[10,43,122,313,608,589],[263,252,303,619]],"218":[[9],[40,49,133],[123,281,52],[908,408,76,463]],"220":[[14,4],[12,81,47],[33,189,316,181],[303,836,830,619]],"222":[[10,5],[55,30,144],[33,106,145],[503,573,864,668]],"223":[[10],[55,97,141],[55,270,199],[594,850,801,733]],"225":[[14,2],[72,55,15],[64,217],[155,731,837,824]],"227":[[8,2],[51,5,133],[43,64,364,31],[355,781,845,690]],"228":[[16,9],[48,18,127],[43,52,316,336],[414,85,585,822]],"231":[[4],[53,0,8],[33,45,111,316],[659,339,836,878]],"234":[[0],[22,119,157],[33,43],[873,532,14,136]],"235":[[0],[20,101,141],[166],[160,908,864,464]],"236":[[1],[62,80,72],[33,116,193,252,270],[663,823,309,837]],"238":[[14,13],[12,108,93],[1,122,181],[295,396,573,483]],"239":[[12],[9,0,72],[43,98,268,84],[680,583,438,508]],"240":[[9],[49,0,72],[43,52,123,108],[909,414,412,551]],"241":[[0],[47,113,157],[33,45,111],[776,339,282,735]],"243":[[12],[46,0,39],[43,84,98,268],[570,417,524,879]],"244":[[9],[46,0,39],[23,43,52,108],[908,583,89,349]],"245":[[10],[46,0,39],[16,43,54,61],[105,417,573,592]],"246":[[5,4],[62,0,8],[33,43,44,88],[349,836,659,591]],"249":[[13,2],[46,0,136],[16,18,311,246],[500,592,396,855]],"250":[[9,2],[46,0,144],[16,18,311,246],[690,572,863,349]],"251":[[13,11],[30,0,0],[73,93,215,345],[722,902,863,483]],"252":[[11],[65,0,84],[1,43,670],[417,691,548,465]],"255":[[9],[66,0,3],[10,45,52],[823,916,908,780]],"258":[[10],[67,0,6],[33,45,55],[659,556,865,619]],"261":[[16],[50,95,155],[33,43,336],[282,370,827,837]],"263":[[0],[53,82,95],[33,45,28],[245,609,667,882]],"265":[[6],[19,0,50],[33,81,40],[226,846,500,919]],"270":[[10,11],[33,44,20],[45,310,71],[686,787,58,483]],"273":[[11],[34,48,124],[33,106,117,71],[14,533,869,891]],"276":[[0,2],[62,0,113],[45,64,116],[586,263,838,748]],"278":[[10,2],[51,93,44],[45,55,48],[87,812,347,592]],"280":[[13,17],[28,36,140],[45,93,104],[875,304,736,748]],"283":[[6,10],[33,0,44],[145,346],[676,552,733,177]],"285":[[11],[27,90,95],[33,71,78],[709,885,480,738]],"287":[[0],[54,0,100],[10,281],[494,409,575,462]],"290":[[6,4],[14,0,50],[10,106,71],[523,564,662,504]],"293":[[0],[43,0,155],[1,310,497],[914,508,664,871]],"296":[[1],[47,62,125],[33,116,28],[359,303,535,742]],"298":[[0,17],[47,37,157],[55,150,39,270,346],[857,409,339,818]],"299":[[5],[5,42,159],[33,106],[105,819,347,911]],"300":[[0],[56,96,147],[33,39,45,252,193],[680,494,882,557]],"302":[[16,7],[51,100,158],[10,43,193,310],[105,261,174,576]],"303":[[8,17],[52,22,125],[310,45,584,230],[418,532,89,900]],"304":[[8,5],[5,69,134],[33,106,189],[457,776,535,659]],"307":[[1,13],[74,0,140],[96,117,93],[823,389,418,722]],"309":[[12],[9,31,58],[33,43,84,86,316],[524,257,417,879]],"311":[[12],[57,0,31],[45,86,98,589,270],[53,736,730,294]],"312":[[12],[58,0,10],[45,86,98,589,270],[58,737,740,294]],"313":[[6],[35,68,158],[33,148,589,104],[226,564,777,837]],"314":[[6],[12,110,158],[33,589,230],[575,736,600,483]],"316":[[3],[64,60,82],[1,108,281],[919,414,347,668]],"318":[[10,16],[24,0,3],[43,44,99],[422,441,792,818]],"320":[[10],[41,12,46],[45,150,310,55],[850,894,303,592]],"322":[[9,4],[12,86,20],[33,45,52],[433,412,303,551]],"324":[[9],[73,70,75],[52,123,110],[234,908,776,876]],"325":[[13],[47,20,82],[150,316,149],[396,208,797,294]],"327":[[0],[20,77,126],[33,383],[276,303,705,557]],"328":[[4],[52,71,125],[28,117,310,364,673,189],[680,751,614,820]],"331":[[11],[8,0,11],[40,43,71],[414,845,539,904]],"333":[[0,2],[30,0,13],[45,64,310,47],[355,850,177,586]],"335":[[0],[17,0,137],[10,43,98],[252,838,827,245]],"336":[[3],[61,0,151],[35,207,44],[58,891,389,748]],"337":[[5,13],[26,0,0],[33,88,93,106,149,95],[855,714,504,464]],"338":[[5,13],[26,0,0],[33,88,93,106,149,95],[910,828,504,221]],"339":[[10,4],[12,107,93],[55,189],[349,716,861,865]],"341":[[10],[52,75,91],[106,145,43],[845,801,389,857]],"343":[[4,13],[26,0,0],[106,189,229],[105,137,877,832]],"345":[[5,11],[21,0,114],[35,132,310,51],[408,503,668,738]],"347":[[5,6],[4,0,33],[10,106,210,300,55],[660,141,349,910]],"349":[[10],[33,12,91],[150],[347,573,585,592]],"351":[[0],[59,0,0],[33],[586,876,284,483]],"352":[[0],[16,0,168],[10,39,122,168,310,20],[729,489,245,718]],"353":[[7],[15,119,130],[228,310,103],[480,882,575,712]],"355":[[7],[26,0,119],[43,228,310,193],[339,409,105,889]],"357":[[11,2],[34,94,139],[16,43,74,75],[747,414,787,738]],"359":[[16],[46,105,154],[10,116,364,43],[789,533,440,891]],"360":[[13],[23,0,140],[133,150,204,227],[105,880,269,894]],"361":[[14],[39,115,141],[43,181,310,104],[740,417,414,901]],"363":[[14,10],[47,115,12],[45,55,111,205],[812,573,303,592]],"366":[[10],[75,0,155],[55,128,250,334],[801,745,202,733]],"369":[[10,5],[33,69,5],[33,106,300,55],[349,659,834,591]],"370":[[10],[33,0,93],[33,204,445,55],[226,391,736,863]],"371":[[15],[69,0,125],[43,52,99,44],[834,833,349,751]],"374":[[8,13],[29,0,135],[33],[828,409,665,508]],"377":[[5],[29,0,5],[88,451,68],[830,776,659,864]],"378":[[14],[29,0,115],[196,451,243],[414,850,105,573]],"379":[[8],[29,0,135],[232,451,368],[776,735,105,893]],"380":[[15,13],[26,0,0],[93,270,500,346],[687,558,850,740]],"381":[[15,13],[26,0,0],[93,270,500,182],[687,551,850,911]],"382":[[10],[2,0,0],[246,352,184],[105,542,739,847]],"383":[[4],[70,0,0],[246,523,184],[830,669,234,221]],"384":[[15,2],[76,0,0],[239,246,184],[557,417,687,751]],"385":[[8,13],[32,0,0],[93,273,156],[911,843,157,504]],"386":[[13],[46,0,0],[35,43,93,104],[878,558,575,855]],"387":[[11],[65,0,75],[33,71,110],[504,830,861,738]],"390":[[9],[66,0,89],[10,43,52],[85,548,8,221]],"393":[[10],[67,0,172],[1,45,145],[588,911,573,592]],"396":[[0,2],[51,0,120],[33,45,98],[282,543,394,276]],"399":[[0],[86,109,141],[33,45,111],[245,254,681,872]],"401":[[6],[61,0,50],[33,45,117],[155,837,830,860]],"403":[[12],[79,22,62],[33,43,84],[823,813,729,550]],"406":[[11,3],[30,38,102],[71,204,74],[552,491,733,483]],"408":[[5],[104,0,125],[29,43],[344,709,394,349]],"410":[[5,8],[5,0,43],[33,182],[659,776,588,591]],"412":[[6],[61,0,142],[33,182,522],[552,455,456,738]],"415":[[6,2],[118,0,55],[16,230,450,522],[681,731,776,147]],"417":[[12],[50,53,10],[45,84,117,98],[739,735,303,819]],"418":[[10],[33,0,41],[33,39,45,346,98],[857,813,916,865]],"420":[[11],[34,0,0],[33,234,670],[79,669,257,668]],"422":[[10],[60,114,159],[55,189,300,106],[733,202,739,592]],"425":[[7,2],[106,84,138],[107,132,310,16],[375,720,347,613]],"427":[[0],[50,103,7],[1,111,150,193],[142,252,14,817]],"431":[[0],[7,20,51],[252,10],[575,667,14,245]],"433":[[13],[26,0,0],[35,149,310,45],[914,826,734,871]],"434":[[3,16],[1,106,51],[10,139,364],[827,680,105,575]],"436":[[8,13],[26,85,134],[33,93,95],[105,776,137,828]],"438":[[5],[5,69,155],[313,383,175],[709,14,668,738]],"439":[[13,17],[43,111,101],[1,93,112,321,383],[881,585,524,855]],"440":[[0],[30,32,132],[1,383,111],[538,69,142,863]],"441":[[0,2],[51,77,145],[64,496,590,45],[664,586,226,871]],"442":[[7,16],[46,0,151],[101,109,174,180,228,425],[575,737,789,668]],"443":[[15,4],[8,0,24],[33,328],[692,417,616,349]],"446":[[0],[53,47,82],[33,118,316,111],[792,788,389,303]],"447":[[1],[80,39,158],[98,193,203],[823,418,813,911]],"449":[[4],[45,0,159],[28,33,44],[659,830,339,864]],"451":[[3,6],[4,97,51],[40,43,228,468],[489,827,152,817]],"453":[[3,1],[107,87,143],[40,310,189,67],[827,813,823,837]],"455":[[11],[26,0,0],[20,22,74],[668,680,489,738]],"456":[[10],[33,114,41],[1],[483,730,573,613]],"458":[[10,2],[33,11,41],[33,145,48],[730,739,347,733]],"459":[[11,14],[117,0,43],[43,181,670],[616,600,202,738]],"479":[[12,7],[26,0,0],[104,310,84],[668,552,730,879]],"480":[[13],[26,0,0],[93,156],[855,396,105,294]],"481":[[13],[26,0,0],[93,156],[722,396,105,294]],"482":[[13],[26,0,0],[93,156],[540,396,58,294]],"483":[[8,15],[46,0,140],[184,232],[687,850,105,911]],"484":[[10,15],[46,0,140],[184,352],[919,850,105,618]],"485":[[9,8],[18,0,49],[43,83,424],[85,749,284,911]],"486":[[0],[112,0,96],[23,109,193],[792,105,480,616]],"487":[[7,15],[46,0,140],[184,225,425,432],[349,712,105,878]],"488":[[13],[26,0,0],[93,104,502],[322,776,261,855]],"489":[[10],[93,0,0],[48,145,346,250],[733,573,500,618]],"490":[[10],[93,0,0],[48,145,346,250],[577,524,730,847]],"491":[[16],[123,0,0],[50,93,109,466],[353,585,552,822]],"492":[[11],[30,0,0],[74,111,230,345],[902,257,177,483]],"493":[[0],[121,0,0],[69,98,322,363,386],[748,878,825,718]],"494":[[13,9],[162,0,0],[93,98,116,488,203],[551,550,295,837]],"495":[[11],[65,0,126],[33,43,22],[807,141,276,434]],"498":[[9],[66,0,47],[33,39,52],[389,344,853,748]],"501":[[10],[67,0,75],[33,39,55],[573,801,533,504]],"504":[[0],[50,51,148],[33,43],[252,689,223,245]],"506":[[0],[72,53,50],[33,43,316,526],[370,34,667,854]],"509":[[16],[7,84,158],[10,28,122,45],[227,792,575,817]],"511":[[11],[82,0,65],[10,73,589,43],[14,680,89,904]],"513":[[9],[82,0,66],[10,83,589,43],[417,876,414,284]],"515":[[10],[82,0,67],[10,346,392,589,43],[417,412,414,323]],"517":[[13],[108,28,140],[111,149,500,381],[322,396,849,832]],"519":[[0,2],[145,105,79],[16,45,43],[163,882,731,843]],"522":[[12],[31,78,157],[98,39],[532,14,394,550]],"524":[[5],[5,133,159],[28,33,106],[776,596,659,591]],"527":[[13,2],[109,103,86],[16,213,316,93],[840,500,595,613]],"529":[[4],[146,159,104],[10,189,300,229],[309,861,916,838]],"531":[[0],[131,144,103],[1,45,270,589],[850,585,273,902]],"532":[[1],[62,125,89],[1,43,117,67],[183,409,665,742]],"535":[[10],[33,93,11],[45,145,497,51],[857,667,339,818]],"538":[[1],[62,39,104],[20,43,69,117],[183,303,309,889]],"539":[[1],[5,39,104],[43,249,117],[409,389,309,837]],"540":[[6,11],[68,34,142],[33,81],[910,427,882,891]],"543":[[6,3],[38,68,3],[111,205,40],[661,141,898,681]],"546":[[11,17],[158,151,34],[71,74,584,270],[676,575,79,465]],"548":[[11],[34,20,102],[71,74,312,270],[823,664,552,870]],"550":[[10],[120,91,104],[39,55,33],[528,370,861,748]],"551":[[4,16],[22,153,83],[43,99,681,28],[827,389,680,838]],"554":[[9],[55,0,39],[33,52,205],[409,729,838,780]],"556":[[11],[11,34,114],[64,71,596,230],[414,735,552,483]],"557":[[6,5],[5,75,133],[28,210,110],[152,830,141,910]],"559":[[16,1],[61,153,22],[29,43,67,28],[389,349,575,813]],"561":[[13,2],[147,98,110],[16,149,357,95],[585,375,840,613]],"562":[[7],[152,0,0],[93,182,310,50],[668,137,396,825]],"564":[[10,5],[116,5,33],[55,110,117,205],[861,872,659,910]],"566":[[5,2],[129,0,193],[43,98,104,88],[910,155,731,878]],"568":[[3],[1,60,106],[1,139,278],[446,105,827,893]],"570":[[16],[149,0,0],[10,43,228],[919,585,548,822]],"572":[[0],[56,101,92],[1,608,270],[333,882,67,860]],"574":[[13],[119,172,23],[1,93,589],[105,585,396,855]],"577":[[13],[142,98,144],[93,149,182,105],[296,683,53,617]],"580":[[10,2],[51,145,93],[55,346],[730,848,847,483]],"582":[[14],[115,81,133],[106,181,310,269],[414,694,347,740]],"585":[[0,11],[34,157,32],[33,293,45],[882,29,853,870]],"587":[[12,2],[9,0,78],[84,98],[556,716,731,582]],"588":[[6],[68,61,99],[43,64,210],[141,891,792,742]],"590":[[11,3],[27,0,144],[71,310,74],[676,575,492,738]],"592":[[10,7],[11,130,6],[71,145,346,40],[347,734,573,592]],"594":[[10],[131,93,144],[1,346,589,392],[812,142,739,863]],"595":[[6,12],[14,127,68],[71,169,210,86],[847,570,414,483]],"597":[[11,8],[160,0,107],[33,106,205],[235,845,596,738]],"599":[[8],[57,58,29],[11,84,20],[813,667,105,783]],"602":[[12],[26,0,0],[33,86,209,451],[503,141,441,721]],"605":[[13],[140,28,148],[93,100,45],[909,737,396,722]],"607":[[7,9],[18,49,151],[52,310,123,107],[202,841,585,551]],"610":[[15],[79,104,127],[10,43,44],[830,440,660,891]],"613":[[14],[81,202,155],[45,117,181,203],[409,872,420,836]],"615":[[14],[26,0,0],[20,159,420,109],[821,694,417,618]],"616":[[6],[93,75,142],[71,182,51],[408,561,539,417]],"618":[[4,12],[9,7,8],[33,55,189,300,117],[909,848,668,819]],"619":[[1],[39,144,120],[1,96],[441,916,836,817]],"621":[[15],[24,125,104],[10,43,468],[680,234,34,775]],"622":[[4,7],[89,103,99],[1,111,310,189],[339,409,183,889]],"624":[[16,8],[128,39,46],[10,43],[389,789,854,891]],"626":[[0],[120,157,43],[33,43,116,228],[532,136,457,394]],"627":[[0,2],[51,125,55],[43,64,31],[731,396,529,748]],"629":[[16,2],[145,142,133],[16,43,31],[492,776,355,877]],"631":[[9],[82,18,73],[20,33,122,468],[414,234,438,748]],"632":[[6,8],[68,55,54],[28,210],[667,660,369,782]],"633":[[16,15],[55,0,0],[33,116,225],[822,840,188,907]],"636":[[6,9],[49,0,68],[52,81],[85,605,503,848]],"638":[[8,1],[154,0,0],[98,43,24,270],[781,910,845,837]],"639":[[5,1],[154,0,0],[98,43,24,270],[910,838,282,837]],"640":[[11,1],[154,0,0],[98,43,24,235,270],[738,875,830,837]],"641":[[2],[158,0,128],[16,310,43],[575,87,330,848]],"642":[[12,2],[158,0,128],[84,310,377,43],[575,542,196,848]],"643":[[15,9],[163,0,0],[424,568],[412,850,907,284]],"644":[[15,12],[164,0,0],[422,568],[813,823,692,820]],"645":[[4,2],[159,0,125],[328,341,479,43],[830,731,355,615]],"646":[[15,14],[46,0,0],[196,568],[751,824,748,820]],"647":[[10,1],[154,0,0],[453,43,24,270],[730,85,58,733]],"648":[[0,13],[32,0,0],[47,93,98,496],[34,917,843,871]],"649":[[6,8],[88,0,0],[98,103,210,393],[245,508,744,417]],"650":[[11],[65,0,171],[33,45,22],[776,830,389,904]],"653":[[9],[66,0,170],[10,39,52],[888,585,85,552]],"656":[[10],[67,0,168],[1,45,145],[585,801,539,592]],"659":[[0],[53,167,37],[33,43,189,97],[409,882,616,245]],"661":[[0,2],[145,0,177],[33,45,64],[529,908,457,344]],"664":[[6],[19,14,132],[33,81],[411,495,777,59]],"667":[[9,0],[79,127,153],[33,43,52],[414,850,908,586]],"669":[[17],[166,0,180],[22,33,584],[736,595,850,465]],"672":[[11],[157,0,179],[33,74],[667,803,830,738]],"674":[[1],[89,104,113],[33,43],[838,389,309,817]],"676":[[0],[169,0,0],[33,45,28],[155,303,34,882]],"677":[[13],[51,151,20],[10,43,252],[295,585,595,464]],"679":[[8,7],[99,0,0],[33,210,425],[911,548,781,891]],"682":[[17],[131,0,165],[230,316,584,186],[683,863,355,871]],"684":[[17],[175,0,84],[33,230,589],[187,852,900,838]],"686":[[16,13],[126,21,151],[33,64,132,95],[681,859,105,354]],"688":[[5,10],[181,97,124],[10,28,110,55],[8,152,309,910]],"690":[[3,10],[38,143,91],[33,108,145,51],[733,396,347,687]],"692":[[10],[178,0,0],[55,150],[504,890,412,618]],"694":[[12,0],[87,8,94],[39,189,1],[311,876,414,586]],"696":[[5,15],[173,0,5],[33,39,46],[158,38,349,394]],"698":[[5,14],[174,0,117],[45,181,227],[105,906,408,601]],"701":[[1,2],[7,84,104],[33,197,468,2],[663,838,731,813]],"702":[[12,17],[167,53,57],[39,609,33],[586,252,417,863]],"703":[[5,17],[29,0,5],[33,106,479,159],[776,105,740,591]],"704":[[15],[157,93,183],[33,145,71],[692,801,347,105]],"707":[[8,17],[158,0,170],[33,587,584],[215,227,689,576]],"708":[[7,11],[30,119,139],[33,310,785],[889,79,339,738]],"710":[[7,11],[53,119,15],[109,271,310,670],[662,680,827,738]],"712":[[14],[20,115,5],[33,106,229],[830,368,776,824]],"714":[[2,15],[119,151,140],[33,71,16],[177,786,417,691]],"716":[[17],[187,0,0],[33,356,113],[414,831,500,668]],"717":[[16,2],[186,0,0],[16,104,269],[482,617,840,822]],"718":[[15,4],[188,0,0],[225,44,20,523,219],[751,890,850,456]],"719":[[5,17],[29,0,0],[33,106,479,159],[900,552,105,601]],"720":[[13,7],[170,0,0],[93,194,271,310,502],[389,548,822,722]],"721":[[9,10],[11,0,0],[43,55,83,311],[790,850,545,909]],"2670":[[17],[166,0,180],[22,33,584],[595,835,295,414]],"722":[[11,2],[65,0,203],[33,45,670],[614,444,660,837]],"725":[[9],[66,0,22],[10,45,52],[389,575,303,221]],"728":[[10],[67,0,204],[1,45,55],[917,236,786,871]],"731":[[0,2],[51,92,53],[64,45],[885,198,908,860]],"734":[[0],[198,173,91],[33,43,228],[252,667,882,245]],"736":[[6],[68,0,0],[11,189,81],[909,414,347,58]],"739":[[1],[52,89,83],[11,145,249],[309,409,420,857]],"741":[[9,2],[216,0,0],[1,45],[483,552,909,613]],"742":[[6,17],[118,19,175],[71,584],[564,79,257,740]],"744":[[5],[51,72,80],[33,43,28],[667,882,861,910]],"746":[[10],[208,0,0],[45,55,270],[456,573,594,294]],"747":[[3,10],[196,7,144],[40,64,469],[845,839,776,812]],"749":[[4],[20,192,39],[189,249,300,334],[776,281,535,659]],"751":[[10,6],[199,0,11],[145,346,611,450],[453,852,14,733]],"753":[[11],[102,0,126],[210,670,74],[276,838,665,891]],"755":[[11,17],[35,27,44],[71,148,310,109],[347,73,577,902]],"757":[[3,9],[212,0,12],[10,139,123],[503,919,687,284]],"759":[[0,1],[218,103,56],[33,43,117],[409,309,665,462]],"761":[[11],[102,12,175],[150,229,589],[813,660,823,872]],"764":[[17],[166,205,30],[35,74,579,22],[863,850,668,902]],"765":[[0,13],[39,140,180],[93,269,495],[816,79,266,855]],"766":[[1],[222,0,128],[33,43,249],[780,389,716,837]],"767":[[6,10],[193,0,50],[28,111,522],[418,792,857,818]],"769":[[7,4],[195,0,8],[71,106,310,28],[841,730,850,864]],"771":[[10],[215,0,109],[68,106,117,226,300,346,270],[894,661,390,864]],"772":[[0],[4,0,0],[33,99,228,286,332],[827,105,899,748]],"774":[[5,2],[197,0,0],[33,111],[414,731,161,591]],"775":[[0],[213,0,0],[111,205],[303,245,282,878]],"776":[[9,15],[75,0,0],[33,123,52],[908,234,776,687]],"777":[[12,8],[160,31,5],[33,84,609,111],[252,529,309,783]],"778":[[7,17],[209,0,0],[10,150,310,383],[789,882,680,712]],"779":[[10,13],[219,173,147],[55,310],[583,424,865,349]],"780":[[0,15],[201,157,13],[497,589,239],[355,433,909,687]],"781":[[7,11],[200,0,0],[71,229,310],[662,904,865,668]],"782":[[15],[171,43,142],[33,43,182],[776,801,548,862]],"785":[[12,17],[226,0,140],[84,98,212,384,604],[583,716,14,813]],"786":[[13,17],[227,0,140],[93,212,310,597,678],[236,417,257,797]],"787":[[11,17],[229,0,140],[18,50,212,249,580,670],[803,616,583,837]],"788":[[10,17],[228,0,140],[54,55,212,287,574,581],[831,414,105,483]],"789":[[13],[109,0,0],[100,150,500],[722,619,221,825]],"793":[[5,3],[224,0,0],[1,35,51,132,321],[668,919,414,483]],"794":[[6,1],[224,0,0],[106,116,612],[660,409,350,742]],"795":[[6,1],[224,0,0],[24,229,364,43],[548,837,454,591]],"796":[[12],[224,0,0],[35,84,268],[315,202,736,909]],"797":[[8,2],[224,0,0],[33,71,106],[105,734,414,613]],"798":[[11,8],[224,0,0],[210,410,75],[910,530,781,891]],"799":[[16,15],[224,0,0],[44,254,256,23],[389,894,692,880]],"800":[[13],[232,0,0],[93,232,451],[920,221,825,775]],"801":[[8,17],[220,0,0],[111,270,360,574,578],[850,53,585,874]],"802":[[1,7],[101,0,0],[68,228,364,425],[612,155,309,813]],"803":[[3],[224,0,0],[31,45,51,64,270],[919,58,890,691]],"805":[[5,8],[224,0,0],[33,106,182,88],[776,456,174,742]],"806":[[9,7],[224,0,0],[52,83,310,113],[881,585,412,714]],"807":[[12],[10,0,0],[10,209,252,468],[8,680,878,14]],"808":[[8],[42,0,0],[39,84,106],[418,409,339,721]],"2019":[[16,0],[82,55,47],[33,39,98],[793,706,489,245]],"2027":[[14,8],[81,0,202],[10,111,117,181],[596,710,508,824]],"2037":[[14],[81,0,117],[39,181,50],[585,137,595,849]],"2050":[[4,8],[8,221,159],[28,232,45],[615,14,865,780]],"2052":[[16],[53,101,155],[10,45],[737,734,575,874]],"2074":[[5,12],[42,5,206],[33,84,111,268,201],[616,559,830,245]],"2088":[[3,16],[143,82,223],[1,139,106],[389,839,105,818]],"2658":[[10,16],[210,0,0],[561,1,45,145],[585,396,347,822]],"810":[[11],[65,0,229],[10,45,785],[157,583,803,775]],"813":[[9],[66,0,236],[33,45,52],[245,136,916,813]],"816":[[10],[67,0,97],[1,45,55],[177,524,412,417]],"819":[[0],[167,0,82],[33,39,44],[389,303,489,738]],"821":[[2],[51,127,145],[43,64,681],[355,776,588,782]],"824":[[6],[68,14,140],[522],[105,295,322,294]],"827":[[16],[50,84,198],[39,98,251],[737,595,740,874]],"829":[[11],[238,144,27],[47,670,229],[226,366,738,147]],"831":[[0],[218,50,171],[33,45,111],[609,208,776,718]],"833":[[10],[173,75,33],[33,55],[423,706,504,910]],"835":[[12],[237,0,155],[33,39,609],[423,14,422,550]],"837":[[5],[243,85,18],[33,108,229],[896,908,105,591]],"840":[[11,15],[247,82,171],[110,310,670],[687,915,738,902]],"843":[[4],[245,61,8],[28,35,189,107],[659,575,441,614]],"845":[[2,10],[241,0,0],[64,254,255,256],[787,177,355,754]],"846":[[10],[33,0,239],[64,453],[916,865,861,14]],"848":[[12,3],[155,9,103],[45,51,175,562,609,715],[734,405,664,871]],"850":[[9,6],[18,73,49],[52,108,35],[908,716,660,891]],"852":[[1],[7,0,101],[43,249,364],[282,857,812,818]],"854":[[7],[133,0,130],[71,110,310],[730,902,577,714]],"856":[[13],[131,107,156],[93,589,791],[105,585,734,871]],"859":[[16,17],[158,119,124],[252,590,44],[303,575,753,817]],"868":[[17],[175,0,165],[33,597,186],[208,881,595,740]],"870":[[1],[4,0,128],[33,182,249],[226,681,533,456]],"871":[[12],[31,0,226],[64,84,55],[433,521,668,909]],"872":[[14,6],[19,0,246],[181,522],[524,355,79,414]],"874":[[5],[249,0,0],[88,335],[853,270,709,591]],"875":[[14],[248,0,0],[33,181],[813,872,853,504]],"876":[[13,0],[39,28,227],[500,589],[902,797,585,863]],"877":[[12,16],[258,0,0],[39,84,43],[861,792,747,878]],"878":[[8],[125,0,134],[33,45,205],[710,174,359,893]],"880":[[12,15],[10,55,146],[33,84],[813,441,680,349]],"881":[[12,14],[10,9,202],[84,181],[729,872,667,836]],"882":[[10,15],[11,173,146],[33,55],[813,692,422,349]],"883":[[10,14],[11,115,202],[55,181],[423,422,667,349]],"884":[[8,15],[135,134,242],[43,232],[257,776,909,687]],"885":[[15,7],[29,151,130],[44,98,310,611],[662,612,680,827]],"888":[[17],[234,0,0],[44,98,232,501,584],[789,910,89,891]],"889":[[1],[235,0,0],[44,98,232,24,469],[339,588,681,303]],"890":[[3,15],[46,0,0],[97,109,342,525],[776,417,919,820]],"891":[[1],[39,0,0],[43,249,203],[309,409,857,349]],"893":[[16,11],[102,0,0],[10,20,22,43],[348,838,817,837]],"894":[[12],[262,0,0],[84,229,219],[417,58,414,879]],"895":[[15],[263,0,0],[11,239,219],[801,53,850,751]],"896":[[14],[264,0,0],[24,33,39],[683,105,667,824]],"897":[[7],[265,0,0],[24,33,39],[414,236,396,825]],"898":[[13,11],[127,0,0],[72,74,93,791],[738,105,548,722]],"905":[[17,2],[56,0,126],[310,584,259],[177,614,681,705]],"4052":[[8],[53,181,127],[10,45],[710,532,418,782]],"4077":[[13],[50,257,107],[33,45,98,39],[900,245,394,828]],"4079":[[13],[82,20,144],[33,174,45],[880,737,585,722]],"4083":[[1],[80,0,113],[28,64,43],[355,533,588,781]],"4144":[[13,2],[172,0,0],[16,93,375],[548,539,58,613]],"4145":[[1,2],[128,0,0],[64,249,116],[398,731,355,754]],"4146":[[16,2],[201,0,0],[16,371,43],[355,188,53,177]],"4222":[[7],[133,0,130],[33,106,310],[504,396,844,825]],"4263":[[16,0],[53,82,95],[33,43,28],[845,263,575,245]],"4554":[[14],[55,0,39],[33,181,301],[861,9,409,780]],"4562":[[4,7],[254,0,0],[93,182,310,50],[668,827,615,712]],"4618":[[4,8],[250,0,0],[33,55,189,300,117],[596,614,668,742]],"6058":[[9,5],[22,18,69],[43,52,316,336],[834,457,344,349]],"6100":[[12,11],[43,9,106],[33,268,84],[605,73,787,720]],"6211":[[16,3],[38,33,22],[33,40,55],[845,661,105,755]],"6215":[[1,3],[39,51,124],[10,43,269],[409,282,706,813]],"6550":[[10],[155,91,104],[39,55,33],[854,454,730,748]],"6570":[[0,7],[149,0,0],[10,43,310],[585,548,575,901]],"906":[[11],[65,0,168],[10,39,670],[299,813,389,817]],"909":[[9],[66,0,109],[33,43,52],[917,303,786,825]],"912":[[10],[67,0,153],[1,45,55],[349,813,681,823]],"915":[[0],[165,82,47],[33,39,574],[747,242,89,868]],"917":[[6],[15,0,198],[33,81,522],[830,141,252,147]],"919":[[6],[68,0,110],[33,43,522],[282,565,454,817]],"921":[[12],[9,30,89],[10,45,84],[409,309,857,721]],"924":[[0],[50,53,20],[1,608,497],[226,252,612,863]],"926":[[17],[20,0,103],[33,45,122],[135,667,735,882]],"928":[[11,0],[48,0,139],[33,230,71],[668,414,347,586]],"931":[[0,2],[22,55,62],[45,64,102],[575,339,370,245]],"932":[[5],[272,5,29],[33,106,88],[282,92,328,591]],"935":[[9],[18,0,49],[43,52,310,109],[533,722,585,712]],"938":[[12],[20,9,6],[33,189],[570,503,414,905]],"940":[[12,2],[277,10,172],[45,64,84],[417,730,848,847]],"942":[[16],[22,50,198],[33,43,184,122],[575,141,706,748]],"944":[[3,0],[84,124,158],[10,43,491],[380,575,92,166]],"946":[[11,7],[274,0,151],[111,205,310,71],[366,668,870,854]],"948":[[4,11],[298,0,0],[35,189,71],[668,330,738,294]],"950":[[5],[271,75,144],[88],[152,659,910,504]],"951":[[11],[34,15,103],[43,670,44],[787,680,907,668]],"953":[[6],[14,0,61],[33,111,28],[377,105,750,855]],"955":[[13],[107,119,3],[45,64,93],[322,396,355,552]],"957":[[17,8],[104,20,124],[310,584,608],[609,780,904,792]],"960":[[10],[183,155,8],[28,55,189],[504,175,402,813]],"962":[[2,16],[145,51,276],[43,64,262,468],[731,14,389,910]],"963":[[10],[41,0,0],[48,55],[813,409,838,818]],"965":[[8,3],[142,0,112],[122,139,123],[899,369,896,898]],"967":[[15,0],[61,0,144],[33,45],[575,680,667,900]],"968":[[8],[297,0,8],[33,35,106],[735,489,776,659]],"969":[[5,3],[295,0,212],[88,106,479],[414,202,595,919]],"971":[[7],[53,0,218],[33,45,122],[708,735,659,878]],"973":[[2,1],[113,77,294],[64,383,24],[823,813,688,872]],"974":[[14],[47,81,125],[33,181],[716,667,303,349]],"976":[[10,13],[104,0,292],[33,453],[875,348,845,891]],"977":[[10],[109,12,41],[33,48,55,321],[864,133,784,135]],"978":[[15,10],[279,0,114],[55,150],[188,777,687,868]],"984":[[4,1],[281,0,0],[30,111,205,241],[830,234,535,878]],"985":[[17,13],[281,0,0],[1,47,50,336],[871,736,236,740]],"986":[[11,16],[281,0,0],[71,74,310],[738,668,89,817]],"987":[[7,17],[281,0,0],[60,109,310],[236,417,414,714]],"988":[[6,1],[281,0,0],[16,52,450],[157,823,713,837]],"989":[[12,4],[281,0,0],[48,84,86,604],[234,909,417,58]],"990":[[4,8],[282,0,0],[30,111,205,604],[559,508,556,713]],"991":[[14,10],[282,0,0],[55,217],[414,730,521,417]],"992":[[1,12],[282,0,0],[28,33,116,292],[409,339,721,665]],"993":[[16,2],[282,0,0],[116,161,314,526],[822,355,417,613]],"994":[[9,3],[282,0,0],[16,18,52,491],[815,545,188,483]],"995":[[5,12],[282,0,0],[88,334,422,423,424],[721,556,508,591]],"996":[[15,14],[270,0,115],[33,43,525],[781,349,533,836]],"999":[[7],[155,0,0],[33,310],[603,396,57,825]],"1001":[[16,11],[286,0,0],[71,180,212,321],[147,822,738,668]],"1002":[[16,14],[285,0,0],[180,181,212,196],[282,575,813,891]],"1003":[[16,4],[284,0,0],[180,212,328,191],[174,845,532,619]],"1004":[[16,9],[287,0,0],[52,180,212,172],[822,876,234,551]],"1005":[[15,16],[281,0,0],[43,44,116,225],[680,692,309,620]],"1006":[[17,1],[282,0,0],[50,104,210,425],[722,900,548,748]],"1007":[[1,15],[288,0,0],[241,784],[713,669,751,891]],"1008":[[12,15],[289,0,0],[84,225,604],[57,847,460,804]],"1009":[[10,15],[281,0,0],[43,46,239,453],[592,558,482,687]],"1010":[[11,13],[282,0,0],[43,270,345,526],[891,369,910,837]],"1012":[[11,7],[301,0,85],[78,110,310,71],[570,733,73,740]],"1014":[[3,1],[302,0,275],[44,67,68,336,693],[899,882,827,817]],"1015":[[3,13],[302,0,119],[10,93,252,260,270],[888,257,414,919]],"1016":[[3,17],[302,0,101],[24,64,98,139,574,251],[839,155,813,837]],"1017":[[11],[128,0,0],[22,73,98,266],[79,155,813,870]],"1020":[[9,15],[281,0,0],[23,43,241,510],[245,349,716,221]],"1021":[[12,15],[281,0,0],[23,239,241,351],[417,53,234,879]],"1022":[[5,13],[282,0,0],[30,43,88,604],[875,869,830,891]],"1023":[[8,13],[282,0,0],[43,93,232,604],[417,548,540,879]],"1024":[[0],[307,0,0],[110,161,229],[585,417,825,105]],"1025":[[3,7],[310,0,0],[110,123,124,139,310,262],[850,776,738,825]],"8128":[[1],[22,83,291],[33,39,526],[369,389,532,823]],"8194":[[3,4],[38,11,109],[33,39,40,300,390],[830,105,661,839]],"8901":[[4,0],[299,0,0],[10,122,341,106,43],[417,397,848,586]]};
  const STARTER_MOVE = {"1":[40,0,0],"2":[50,1,0],"4":[18,0,0],"8":[75,14,0],"9":[75,12,0],"10":[40,0,0],"11":[55,0,0],"14":[-2,0,0],"16":[40,2,1],"18":[0,0,2],"19":[45,2,0],"20":[15,0,0],"22":[45,11,0],"23":[65,0,0],"24":[30,1,0],"28":[0,4,2],"29":[70,0,0],"30":[65,0,0],"31":[15,0,0],"33":[40,0,0],"34":[85,0,0],"35":[15,0,0],"38":[120,0,0],"39":[0,0,2],"40":[15,3,0],"43":[0,0,2],"44":[60,16,0],"45":[0,0,2],"46":[0,0,2],"47":[0,0,2],"48":[0,0,2],"50":[0,0,2],"51":[40,3,1],"52":[40,9,1],"53":[90,9,1],"54":[0,14,2],"55":[40,10,1],"57":[90,10,1],"58":[90,14,1],"59":[110,14,1],"60":[65,13,1],"61":[65,10,1],"64":[35,2,0],"67":[-1,1,0],"68":[-1,1,0],"69":[-1,1,0],"71":[20,11,1],"72":[40,11,1],"73":[0,11,2],"74":[0,11,2],"75":[55,11,0],"76":[60,11,1],"77":[0,3,2],"78":[0,11,2],"79":[0,11,2],"81":[0,6,2],"83":[35,9,1],"84":[40,12,1],"85":[90,12,1],"86":[0,12,2],"87":[110,12,1],"88":[50,5,0],"89":[100,4,0],"90":[250,4,0],"92":[0,3,2],"93":[50,13,1],"95":[0,13,2],"96":[0,13,2],"97":[0,13,2],"98":[40,0,0],"99":[20,0,0],"100":[0,13,2],"101":[-1,7,1],"102":[0,0,2],"103":[0,0,2],"104":[0,0,2],"105":[0,0,2],"106":[0,0,2],"107":[0,0,2],"108":[0,0,2],"109":[0,7,2],"110":[0,10,2],"111":[0,0,2],"112":[0,13,2],"113":[0,13,2],"114":[0,14,2],"115":[0,13,2],"116":[0,0,2],"117":[-1,0,0],"118":[0,0,2],"122":[30,7,0],"123":[30,3,1],"124":[65,3,1],"128":[35,10,0],"132":[10,0,0],"133":[0,13,2],"135":[0,0,2],"136":[130,1,0],"137":[0,0,2],"139":[0,3,2],"140":[15,0,0],"141":[80,6,0],"142":[0,0,2],"144":[0,0,2],"145":[40,10,1],"147":[0,11,2],"148":[0,0,2],"149":[-1,13,1],"150":[0,0,2],"152":[100,10,0],"154":[18,0,0],"155":[50,4,0],"156":[0,13,2],"157":[75,5,0],"158":[80,0,0],"159":[0,0,2],"160":[0,0,2],"161":[80,0,1],"163":[80,0,0],"166":[0,0,2],"168":[60,16,0],"169":[0,6,2],"172":[60,9,0],"174":[0,7,2],"175":[-1,0,0],"177":[100,2,1],"180":[0,7,2],"181":[40,14,1],"182":[0,0,2],"183":[40,1,0],"184":[0,0,2],"186":[0,17,2],"187":[0,0,2],"188":[90,3,1],"189":[20,4,1],"191":[0,4,2],"193":[0,0,2],"194":[0,7,2],"196":[55,14,1],"197":[0,1,2],"198":[30,4,0],"199":[0,0,2],"201":[0,5,2],"202":[75,11,1],"203":[0,0,2],"204":[0,17,2],"205":[30,5,0],"207":[0,0,2],"208":[0,0,2],"209":[65,12,0],"210":[40,6,0],"212":[0,0,2],"213":[0,0,2],"215":[0,0,2],"217":[-1,0,0],"219":[0,0,2],"220":[0,0,2],"221":[100,9,0],"223":[100,1,0],"225":[60,15,1],"226":[0,0,2],"227":[0,0,2],"228":[40,16,0],"229":[50,0,0],"230":[0,0,2],"232":[50,8,0],"234":[0,0,2],"235":[0,11,2],"236":[0,17,2],"237":[60,0,1],"238":[100,1,0],"239":[40,15,1],"240":[0,10,2],"241":[0,9,2],"242":[80,16,0],"243":[-1,13,1],"245":[80,0,0],"246":[60,5,1],"249":[40,1,0],"250":[35,10,1],"251":[-1,16,0],"252":[40,0,0],"254":[0,0,2],"255":[-1,0,1],"256":[0,0,2],"257":[95,9,1],"259":[0,16,2],"260":[0,16,2],"261":[0,9,2],"262":[0,16,2],"263":[70,0,0],"266":[0,0,2],"267":[0,0,2],"268":[0,12,2],"269":[0,16,2],"270":[0,0,2],"271":[0,13,2],"273":[0,0,2],"275":[0,11,2],"276":[120,1,0],"278":[0,0,2],"281":[0,0,2],"282":[65,16,0],"284":[150,9,1],"286":[0,13,2],"287":[0,0,2],"292":[15,1,0],"293":[0,0,2],"294":[-2,0,1],"295":[95,13,1],"296":[95,13,1],"299":[85,9,0],"300":[0,4,2],"301":[30,14,0],"303":[0,0,2],"304":[90,0,1],"309":[90,8,0],"310":[30,7,0],"311":[50,0,1],"312":[0,11,2],"313":[0,16,2],"314":[60,2,1],"315":[130,9,1],"316":[0,0,2],"321":[0,0,2],"322":[0,13,2],"323":[150,10,1],"328":[35,4,0],"330":[90,10,1],"331":[25,11,0],"332":[60,2,0],"333":[25,14,0],"334":[0,8,2],"335":[0,0,2],"336":[0,0,2],"339":[-2,0,0],"341":[55,4,1],"342":[50,3,0],"343":[60,0,0],"344":[120,12,0],"345":[60,11,1],"346":[0,10,2],"347":[-2,0,1],"348":[90,11,0],"349":[-2,0,0],"350":[25,5,0],"351":[60,12,1],"352":[60,10,1],"353":[140,8,1],"354":[140,13,1],"355":[0,2,2],"356":[0,13,2],"357":[0,13,2],"359":[100,1,0],"360":[-1,8,0],"363":[-1,0,0],"364":[30,0,0],"366":[0,2,2],"368":[-1,8,0],"369":[70,6,0],"370":[120,1,0],"371":[50,16,0],"375":[0,13,2],"377":[0,13,2],"380":[0,3,2],"381":[0,0,2],"382":[0,0,2],"383":[0,0,2],"384":[0,13,2],"386":[-1,16,0],"389":[70,16,0],"390":[0,3,2],"391":[0,13,2],"392":[0,10,2],"393":[0,12,2],"394":[120,9,0],"396":[80,1,1],"397":[0,5,2],"398":[80,3,0],"402":[80,11,0],"405":[90,6,1],"408":[80,5,1],"409":[75,1,0],"410":[40,1,1],"411":[120,1,1],"412":[90,11,1],"414":[90,4,1],"417":[-2,0,1],"418":[40,8,0],"420":[40,14,0],"422":[65,12,0],"423":[65,14,0],"424":[65,9,0],"425":[40,7,0],"427":[70,13,0],"432":[0,2,2],"433":[0,13,2],"434":[130,15,1],"438":[120,11,0],"440":[70,3,0],"441":[120,3,0],"442":[80,8,0],"444":[100,5,0],"445":[0,0,2],"446":[0,5,2],"450":[60,6,0],"451":[50,12,1],"452":[120,11,0],"453":[40,10,0],"454":[90,6,0],"455":[0,6,2],"456":[0,6,2],"457":[150,5,0],"460":[100,15,1],"462":[-1,0,0],"463":[100,9,1],"464":[0,16,2],"465":[120,11,1],"466":[60,7,1],"468":[0,16,2],"469":[0,5,2],"479":[50,5,0],"480":[60,1,0],"482":[95,3,1],"483":[-2,0,1],"486":[-1,12,1],"488":[50,9,0],"489":[-2,0,0],"491":[40,3,1],"492":[95,16,0],"494":[0,0,2],"495":[0,0,2],"496":[60,0,1],"497":[40,0,1],"500":[20,13,1],"501":[0,1,2],"502":[0,13,2],"503":[80,10,1],"504":[-2,0,0],"508":[-2,0,0],"510":[60,9,1],"513":[0,0,2],"521":[70,12,1],"522":[50,6,1],"523":[60,4,0],"524":[60,14,1],"525":[60,15,0],"526":[0,0,2],"528":[90,12,0],"529":[80,4,0],"530":[40,15,0],"531":[60,13,0],"532":[75,11,0],"533":[90,1,0],"535":[-1,9,0],"538":[0,11,2],"539":[90,16,1],"540":[100,13,1],"541":[25,0,0],"542":[110,2,1],"543":[120,0,0],"545":[100,9,1],"546":[120,0,1],"547":[75,0,1],"548":[85,1,1],"550":[130,12,0],"551":[130,9,1],"552":[80,9,1],"556":[85,14,0],"557":[180,9,0],"558":[100,9,1],"559":[100,12,0],"561":[0,1,2],"562":[120,3,1],"564":[0,6,2],"565":[50,6,0],"568":[0,0,2],"570":[65,12,1],"572":[90,11,0],"573":[70,14,1],"574":[40,17,1],"575":[0,16,2],"576":[0,16,2],"577":[50,17,1],"578":[0,17,2],"579":[0,17,2],"580":[0,11,2],"581":[0,17,2],"582":[0,12,2],"583":[90,17,0],"584":[40,17,1],"585":[95,17,1],"586":[140,0,1],"587":[0,17,2],"588":[0,8,2],"589":[0,0,2],"590":[0,0,2],"591":[100,5,0],"592":[110,10,1],"594":[15,10,1],"595":[75,9,1],"596":[0,11,2],"597":[0,17,2],"600":[0,6,2],"601":[-2,0,1],"603":[0,0,2],"604":[0,12,2],"605":[80,17,1],"608":[0,17,2],"609":[20,12,0],"611":[20,6,1],"612":[40,1,0],"613":[80,2,1],"614":[90,4,0],"615":[90,4,0],"616":[90,4,0],"617":[140,17,1],"618":[110,10,1],"619":[120,4,0],"620":[120,2,0],"659":[0,4,2],"660":[100,6,0],"661":[0,3,2],"662":[90,7,0],"663":[85,16,0],"664":[90,10,1],"665":[100,14,0],"667":[95,4,0],"668":[0,11,2],"669":[62,11,0],"670":[40,11,0],"672":[0,3,2],"673":[0,0,2],"676":[90,6,1],"678":[0,13,2],"680":[90,9,0],"681":[20,16,0],"683":[0,13,2],"686":[100,0,1],"687":[100,15,1],"688":[85,11,0],"689":[0,13,2],"690":[120,2,0],"691":[110,15,1],"692":[100,15,0],"693":[60,16,0],"694":[0,14,2],"705":[130,17,1],"706":[85,13,0],"708":[85,7,0],"709":[40,5,0],"710":[85,10,0],"712":[90,7,0],"713":[100,8,0],"714":[100,7,1],"715":[0,0,2],"716":[80,12,0],"717":[-1,17,1],"718":[120,0,0],"720":[150,9,1],"721":[100,12,0],"722":[100,13,1],"729":[50,12,0],"730":[90,10,1],"731":[90,2,0],"733":[60,10,1],"734":[60,12,1],"735":[60,9,0],"736":[80,13,1],"737":[80,16,1],"738":[100,11,0],"739":[100,14,1],"740":[120,17,1],"742":[60,8,0],"744":[100,15,1],"745":[85,10,1],"747":[0,0,2],"748":[0,1,2],"749":[0,5,2],"750":[0,13,2],"751":[50,15,0],"753":[0,1,2],"754":[80,12,0],"755":[80,10,0],"775":[0,15,2],"776":[80,1,0],"777":[0,17,2],"780":[120,9,0],"781":[100,8,0],"782":[100,8,0],"783":[110,12,0],"784":[60,15,0],"785":[40,11,0],"786":[80,12,1],"787":[90,11,1],"788":[90,11,0],"789":[75,17,0],"790":[90,17,1],"791":[0,10,2],"792":[0,16,2],"793":[80,16,0],"797":[80,13,1],"799":[25,15,0],"801":[90,3,1],"803":[55,11,0],"804":[70,12,1],"807":[70,9,1],"812":[60,10,0],"813":[20,14,0],"815":[70,4,1],"816":[0,11,2],"817":[75,16,0],"818":[25,10,0],"819":[80,12,1],"820":[150,15,1],"821":[90,13,1],"822":[90,16,1],"823":[90,1,0],"824":[120,14,0],"825":[110,7,1],"826":[80,13,1],"827":[80,3,0],"828":[90,13,0],"830":[65,5,0],"831":[100,17,1],"832":[70,13,1],"833":[120,9,0],"834":[120,10,0],"835":[150,11,1],"836":[120,14,0],"837":[-2,0,0],"838":[120,4,0],"839":[60,3,0],"840":[80,13,1],"841":[75,7,1],"843":[90,1,0],"844":[65,7,1],"845":[65,16,0],"846":[100,2,1],"847":[100,12,1],"848":[100,4,1],"849":[0,13,2],"850":[0,13,2],"852":[0,6,2],"853":[120,1,0],"854":[50,7,0],"855":[80,13,1],"857":[60,10,0],"859":[100,8,0],"860":[20,0,0],"861":[80,14,0],"862":[120,15,0],"863":[0,0,2],"864":[40,5,0],"865":[35,10,0],"868":[0,0,2],"869":[85,16,0],"870":[70,11,0],"871":[80,9,1],"872":[80,10,0],"873":[90,0,0],"874":[120,8,1],"875":[80,13,0],"876":[80,10,1],"877":[-1,16,1],"878":[100,1,0],"879":[100,12,1],"880":[0,0,2],"881":[0,14,2],"882":[0,0,2],"885":[50,11,0],"887":[120,0,0],"888":[40,13,1],"889":[50,7,0],"890":[120,9,1],"891":[90,9,0],"893":[160,8,0],"894":[-1,16,0],"896":[80,9,0],"897":[80,16,0],"898":[100,3,0],"899":[100,1,0],"900":[100,17,0],"901":[130,0,1],"902":[80,11,1],"904":[100,11,0],"905":[65,12,1],"906":[120,0,1],"907":[80,15,1],"908":[0,9,2],"909":[70,12,1],"910":[95,5,0],"911":[50,8,1],"914":[80,17,1],"915":[75,9,0],"916":[100,12,0],"917":[75,13,1],"919":[100,3,1],"920":[100,15,1]};
  const STARTER_FINAL = {"1":[82,100],"4":[84,109],"7":[83,85],"10":[45,90],"13":[90,45],"16":[80,70],"19":[81,50],"21":[90,61],"23":[95,65],"27":[100,45],"29":[92,75],"32":[102,85],"37":[76,81],"41":[90,70],"43":[80,110],"46":[95,60],"48":[65,90],"50":[100,50],"52":[70,65],"54":[82,95],"56":[115,50],"58":[110,100],"60":[95,70],"63":[50,135],"66":[130,65],"69":[105,100],"72":[70,80],"74":[120,55],"77":[100,80],"79":[75,100],"81":[70,130],"83":[90,58],"84":[110,60],"86":[70,70],"88":[105,65],"90":[95,85],"92":[65,130],"95":[85,55],"96":[73,73],"98":[130,50],"100":[50,80],"102":[105,125],"104":[80,50],"108":[85,80],"109":[90,85],"111":[140,55],"114":[100,110],"115":[95,40],"116":[95,95],"118":[92,65],"120":[75,100],"123":[110,55],"127":[125,55],"128":[100,40],"129":[125,60],"131":[85,85],"132":[48,48],"133":[65,110],"137":[80,135],"138":[60,115],"140":[115,65],"142":[105,60],"144":[85,95],"145":[90,125],"146":[100,125],"147":[134,100],"150":[110,154],"151":[100,100],"152":[82,83],"155":[84,119],"158":[105,79],"161":[76,45],"163":[50,86],"165":[35,55],"167":[90,60],"170":[58,76],"172":[85,95],"173":[70,95],"174":[70,85],"175":[50,120],"177":[75,95],"179":[75,115],"187":[55,55],"190":[100,60],"191":[75,105],"193":[76,116],"194":[85,65],"198":[125,105],"200":[60,105],"201":[72,72],"203":[90,110],"204":[90,60],"206":[100,85],"207":[95,45],"209":[120,60],"211":[95,55],"213":[10,10],"214":[125,40],"215":[120,45],"216":[140,45],"218":[50,90],"220":[130,70],"222":[55,65],"223":[105,105],"225":[55,65],"227":[80,40],"228":[90,110],"231":[120,60],"234":[105,105],"235":[20,20],"236":[120,35],"238":[50,115],"239":[123,95],"240":[95,125],"241":[80,40],"243":[85,115],"244":[115,90],"245":[75,90],"246":[134,95],"249":[90,90],"250":[130,110],"251":[100,100],"252":[85,105],"255":[120,110],"258":[110,85],"261":[90,60],"263":[70,50],"265":[70,100],"270":[70,90],"273":[100,90],"276":[85,75],"278":[50,95],"280":[65,125],"283":[60,100],"285":[130,60],"287":[160,95],"290":[90,50],"293":[91,91],"296":[120,40],"298":[50,60],"299":[55,75],"300":[65,55],"302":[75,65],"303":[85,55],"304":[110,60],"307":[60,60],"309":[75,105],"311":[50,85],"312":[40,75],"313":[73,47],"314":[47,73],"316":[73,73],"318":[120,95],"320":[90,90],"322":[100,105],"324":[85,85],"325":[45,90],"327":[60,60],"328":[100,80],"331":[115,115],"333":[70,70],"335":[115,60],"336":[100,100],"337":[55,95],"338":[95,55],"339":[78,76],"341":[120,90],"343":[70,70],"345":[81,81],"347":[125,70],"349":[60,100],"351":[70,70],"352":[90,60],"353":[115,83],"355":[100,65],"357":[68,72],"359":[130,75],"360":[33,33],"361":[80,80],"363":[80,95],"366":[104,94],"369":[90,45],"370":[30,40],"371":[135,110],"374":[135,95],"377":[100,50],"378":[50,100],"379":[75,75],"380":[80,110],"381":[90,130],"382":[100,150],"383":[150,100],"384":[150,150],"385":[100,100],"386":[150,150],"387":[109,75],"390":[104,104],"393":[86,111],"396":[120,50],"399":[85,55],"401":[85,55],"403":[120,95],"406":[70,125],"408":[165,65],"410":[52,47],"412":[94,94],"415":[80,80],"417":[45,45],"418":[105,85],"420":[60,87],"422":[83,92],"425":[80,90],"427":[76,54],"431":[82,64],"433":[50,95],"434":[93,71],"436":[89,79],"438":[100,30],"439":[85,110],"440":[10,75],"441":[65,92],"442":[92,92],"443":[130,80],"446":[110,65],"447":[110,115],"449":[112,68],"451":[90,60],"453":[106,86],"455":[100,90],"456":[69,69],"458":[40,80],"459":[92,92],"479":[50,95],"480":[75,75],"481":[105,105],"482":[125,125],"483":[120,150],"484":[120,150],"485":[90,130],"486":[160,80],"487":[100,100],"488":[70,75],"489":[80,80],"490":[100,100],"491":[90,135],"492":[100,100],"493":[120,120],"494":[100,100],"495":[75,75],"498":[123,100],"501":[108,100],"504":[85,60],"506":[110,45],"509":[88,88],"511":[98,98],"513":[98,98],"515":[98,98],"517":[55,107],"519":[115,65],"522":[100,80],"524":[135,60],"527":[57,77],"529":[135,50],"531":[60,60],"532":[140,55],"535":[95,85],"538":[100,30],"539":[125,30],"540":[103,70],"543":[100,55],"546":[67,77],"548":[105,50],"550":[92,80],"551":[117,65],"554":[140,30],"556":[86,106],"557":[105,65],"559":[90,45],"561":[58,103],"562":[50,95],"564":[108,83],"566":[140,112],"568":[95,60],"570":[105,120],"572":[95,65],"574":[55,95],"577":[65,125],"580":[87,87],"582":[95,110],"585":[100,60],"587":[75,75],"588":[135,60],"590":[85,85],"592":[60,85],"594":[75,40],"595":[77,97],"597":[94,54],"599":[100,70],"602":[115,105],"605":[75,125],"607":[55,145],"610":[147,60],"613":[130,70],"615":[50,95],"616":[70,100],"618":[66,81],"619":[125,95],"621":[120,60],"622":[124,55],"624":[135,60],"626":[110,40],"627":[83,112],"629":[65,55],"631":[97,105],"632":[109,48],"633":[105,125],"636":[60,135],"638":[90,90],"639":[129,72],"640":[90,90],"641":[115,125],"642":[115,125],"643":[120,150],"644":[150,120],"645":[125,115],"646":[130,130],"647":[72,129],"648":[77,128],"649":[120,120],"650":[107,74],"653":[69,114],"656":[95,103],"659":[56,50],"661":[81,74],"664":[52,90],"667":[68,109],"669":[65,112],"672":[100,97],"674":[124,69],"676":[80,65],"677":[48,83],"679":[50,50],"682":[72,99],"684":[80,85],"686":[92,68],"688":[105,54],"690":[75,97],"692":[73,120],"694":[55,109],"696":[121,69],"698":[77,99],"701":[92,74],"702":[58,81],"703":[50,50],"704":[100,110],"707":[80,80],"708":[110,65],"710":[90,58],"712":[127,34],"714":[70,97],"716":[131,131],"717":[131,131],"718":[100,81],"719":[100,100],"720":[110,150],"721":[110,130],"2670":[65,125],"722":[112,95],"725":[115,80],"728":[74,126],"731":[120,75],"734":[110,55],"736":[70,145],"739":[132,62],"741":[70,98],"742":[55,95],"744":[115,55],"746":[20,25],"747":[63,53],"749":[125,55],"751":[70,50],"753":[105,80],"755":[45,90],"757":[64,111],"759":[125,55],"761":[120,50],"764":[52,82],"765":[60,90],"766":[120,40],"767":[125,60],"769":[75,100],"771":[60,30],"772":[95,95],"774":[60,60],"775":[115,75],"776":[78,91],"777":[98,40],"778":[90,50],"779":[105,70],"780":[60,135],"781":[131,86],"782":[110,100],"785":[115,95],"786":[85,130],"787":[130,85],"788":[75,95],"789":[137,113],"793":[53,127],"794":[139,53],"795":[137,137],"796":[89,173],"797":[101,107],"798":[181,59],"799":[101,97],"800":[107,127],"801":[95,130],"802":[125,90],"803":[73,127],"805":[131,53],"806":[127,151],"807":[112,102],"808":[143,80],"2019":[71,40],"2027":[100,25],"2037":[67,81],"2050":[100,50],"2052":[60,75],"2074":[120,55],"2088":[105,65],"2658":[95,103],"810":[125,60],"813":[116,65],"816":[85,125],"819":[95,55],"821":[87,53],"824":[45,80],"827":[58,87],"829":[50,80],"831":[80,60],"833":[115,48],"835":[90,90],"837":[80,80],"840":[80,120],"843":[107,65],"845":[85,85],"846":[123,60],"848":[98,114],"850":[115,90],"852":[118,70],"854":[65,134],"856":[90,136],"859":[120,95],"868":[60,110],"870":[100,70],"871":[101,91],"872":[65,125],"874":[125,20],"875":[80,65],"876":[65,105],"877":[95,70],"878":[130,80],"880":[100,80],"881":[100,90],"882":[90,70],"883":[90,80],"884":[105,125],"885":[120,100],"888":[120,80],"889":[120,80],"890":[85,145],"891":[130,63],"893":[120,70],"894":[100,100],"895":[100,100],"896":[145,65],"897":[65,145],"898":[80,80],"905":[115,135],"4052":[110,50],"4077":[100,80],"4079":[100,100],"4083":[135,68],"4144":[85,125],"4145":[125,85],"4146":[85,100],"4222":[95,145],"4263":[90,60],"4554":[140,30],"4562":[95,50],"4618":[81,66],"6058":[115,95],"6100":[50,80],"6211":[115,65],"6215":[130,40],"6550":[112,80],"6570":[100,125],"906":[110,81],"909":[75,110],"912":[120,85],"915":[100,59],"917":[79,52],"919":[102,52],"921":[115,70],"924":[75,65],"926":[80,50],"928":[69,125],"931":[96,45],"932":[100,45],"935":[60,125],"938":[64,103],"940":[70,105],"942":[120,60],"944":[95,80],"946":[115,80],"948":[70,80],"950":[100,35],"951":[108,108],"953":[50,115],"955":[60,101],"957":[75,70],"960":[100,50],"962":[103,60],"963":[70,53],"965":[119,54],"967":[95,85],"968":[85,60],"969":[55,130],"971":[101,50],"973":[115,75],"974":[113,45],"976":[102,78],"977":[100,65],"978":[50,120],"984":[131,53],"985":[65,65],"986":[127,79],"987":[55,135],"988":[135,85],"989":[81,121],"990":[112,72],"991":[80,124],"992":[140,50],"993":[80,122],"994":[70,140],"995":[134,70],"996":[145,75],"999":[60,133],"1001":[85,95],"1002":[120,90],"1003":[110,55],"1004":[80,135],"1005":[139,55],"1006":[130,120],"1007":[135,85],"1008":[85,135],"1009":[83,125],"1010":[130,70],"1012":[60,121],"1014":[128,58],"1015":[75,130],"1016":[91,70],"1017":[120,60],"1020":[115,65],"1021":[73,137],"1022":[120,68],"1023":[72,122],"1024":[65,65],"1025":[88,88],"8128":[110,30],"8194":[75,45],"8901":[70,135]};     // [ataque, atq. especial] da evolução final
  const ABILITY_SCORE = {"37":10,"74":10,"3":6,"91":6,"168":6,"236":6,"22":5,"136":5,"98":5,"144":4,"181":5,"125":4,"101":3,"26":4,"70":4,"2":4,"45":2,"153":5,"224":5,"32":3,"5":2,"62":3,"33":2,"34":2,"110":4,"92":4,"184":5,"182":5,"174":5,"206":5,"173":3,"89":3,"178":3,"292":4,"158":2,"109":3,"169":4,"47":3,"88":3,"148":2,"97":2,"105":2,"18":2,"11":2,"10":2,"157":2,"114":2,"31":2,"30":2,"90":3,"63":2,"94":2,"66":1,"67":1,"65":1,"68":1,"159":2,"255":5,"234":6,"235":4,"262":4,"263":4,"276":4,"244":4,"199":5,"200":3,"246":4,"281":3,"282":3,"283":4,"54":-10,"112":-10,"129":-6,"103":-4,"100":-4,"96":-2,"118":-2,"50":-1,"237":-1,"53":-1,"35":-1,"1":-1};
  // Ajusta o inicial antes de pôr no time (Leo, 14/12): fêmea quando der, melhor habilidade, natureza, golpes (inclui golpes
  // de ovo destravados), Tera e passiva ligada.
  function prepareStarter(h, id) {
    const gd = SCENE.gameData, dex = gd.dexData[id], sd = gd.starterData[id], ex = STARTER_EXT[id];
    if (!dex || !sd || !ex) return "";
    const fin = STARTER_FINAL[id] || [100, 100];
    const phys = fin[0] >= fin[1];
    const finalTypes = (STARTER_EVO[id] || [0, ex[0]])[1];
    const prefs = h.starterPreferences[id] = Object.assign({}, h.starterPreferences[id] || {});
    const notes = [];
    try { if (BigInt(dex.caughtAttr) & 8n) { prefs.female = true; notes.push("fêmea"); } } catch {}
    try { const v = starterVariant(id); if (v >= 0) { prefs.shiny = true; prefs.variant = v; notes.push(`shiny, sorte ${v + 1}`); } } catch {}
    // habilidade
    try {
      const aa = sd.abilityAttr || 0, ab = ex[1];
      const single = !ab[1] || ab[1] === ab[0];
      const unl = [aa & 1, single ? (aa & 2) && !(aa & 1) : aa & 2, aa & 4];
      let bi = -1, bv = -99;
      for (let i = 0; i < 3; i++) { if (!unl[i] || !ab[i]) continue; const v = (ABILITY_SCORE[ab[i]] || 0) + (i === 2 ? 0.5 : 0); if (v > bv) { bv = v; bi = i; } }
      if (bi >= 0) prefs.abilityIndex = bi;
    } catch {}
    // natureza: sobe o ataque principal, baixa o que não usa
    try {
      const nats = gd.getNaturesForAttr(dex.natureAttr) || [];
      const w = [phys ? 1 : 0, 0.3, 0.7, phys ? 0 : 1, 0.3];          // [Atk, Def, Spe, SpA, SpD]
      let bn = null, bv = -9;
      for (const n of nats) { const up = Math.floor(n / 5), dn = n % 5; const v = up === dn ? 0 : w[up] - w[dn]; if (v > bv) { bv = v; bn = n; } }
      if (bn !== null) prefs.nature = bn;
    } catch {}
    // golpes: os de nível até 5 + golpes de ovo destravados
    const pool = ex[2].slice();
    ex[3].forEach((m, i) => { if (sd.eggMoves & (1 << i)) pool.push(m); });
    const val = m => {
      const mi = STARTER_MOVE[m]; if (!mi) return 0;
      if (mi[0] === -2) return (mi[2] === (phys ? 0 : 1)) ? 70 : 0;   // golpe de buff do ataque principal
      if (mi[2] === 2) return 0;
      const pw = mi[0] > 0 ? mi[0] : 50;
      const stab = ex[0].includes(mi[1]) || finalTypes.includes(mi[1]) ? 1.5 : 1;
      return pw * stab * (mi[2] === (phys ? 0 : 1) ? 1 : 0.6);
    };
    const chosen = [], typesUsed = new Set();
    let setup = false;
    const ranked = [...new Set(pool)].map(m => ({ m, v: val(m) })).sort((a, b) => b.v - a.v);
    for (const x of ranked) {
      if (chosen.length >= 4) break;
      const mi = STARTER_MOVE[x.m] || [0, 0, 2];
      let v = x.v;
      if (mi[0] === -2) { if (setup) continue; setup = true; }
      else if (mi[2] !== 2 && typesUsed.has(mi[1])) v *= 0.3;
      if (v <= 0 && chosen.length >= 1) continue;
      chosen.push(x.m); if (mi[2] !== 2) typesUsed.add(mi[1]);
    }
    for (const x of ranked) { if (chosen.length >= 4) break; if (!chosen.includes(x.m)) chosen.push(x.m); }
    const eggUsed = chosen.filter(m => ex[3].includes(m)).length;
    // Tera: o tipo do inicial que mais aparece nos golpes de dano escolhidos
    try {
      let bt = ex[0][0], bv = -1;
      for (const t of ex[0]) { const v = chosen.reduce((a, m) => a + ((STARTER_MOVE[m] || [])[1] === t ? val(m) : 0), 0); if (v > bv) { bv = v; bt = t; } }
      prefs.tera = bt;
    } catch {}
    // passiva destravada mas desligada: liga
    try { if ((sd.passiveAttr & 1) && !(sd.passiveAttr & 2)) { sd.passiveAttr |= 2; notes.push("passiva ligada"); } } catch {}
    try { h.setStarterDetails(id, false); } catch {}
    if (chosen.length) h.starterMoveset = chosen.slice(0, 4);
    if (eggUsed) notes.push(`${eggUsed} golpe(s) de ovo`);
    return notes.join(", ");
  }
  // ---------------- v0.24.14: máquina de ovos (código do jogo: egg-gacha-ui-handler.ts) ----------------
  // Máquinas (GachaType): 0 golpes, 1 lendário, 2 shiny. Vouchers (VoucherType): 0 comum, 1 Plus, 2 Premium, 3 Dourado.
  // Opções do menu: 0 = 1 comum → 1 ovo, 1 = 10 comuns → 10 ovos, 2 = 1 Plus → 5, 3 = 1 Premium → 10, 4 = 1 Dourado → 25.
  // Limite: no máximo 99 ovos guardados (gameData.eggs); se não cabe, o jogo recusa ("tooManyEggs").
  const EGG_MAX = 99;
  const GACHA_OPTS = [{ c: 4, v: 3, n: 1, eggs: 25, nm: "Dourado" }, { c: 3, v: 2, n: 1, eggs: 10, nm: "Premium" }, { c: 2, v: 1, n: 1, eggs: 5, nm: "Plus" }, { c: 1, v: 0, n: 10, eggs: 10, nm: "comum x10" }, { c: 0, v: 0, n: 1, eggs: 1, nm: "comum" }];
  async function spendVouchers() {
    if (!CONFIG.gastarVouchers || !sceneOK()) return;
    const gd = SCENE.gameData, vc = gd?.voucherCounts;
    if (!vc) return;
    const total = [0, 1, 2, 3].reduce((a, k) => a + (vc[k] || 0), 0);
    if (!total) return;
    const room = () => EGG_MAX - (gd.eggs?.length || 0);
    if (room() <= 0) { log(`Vouchers guardados (${vc[0] || 0} comum, ${vc[1] || 0} Plus, ${vc[2] || 0} Premium, ${vc[3] || 0} Dourado): a incubadora está cheia (${EGG_MAX} ovos).`); return; }
    const pick = () => GACHA_OPTS.find(o => (vc[o.v] || 0) >= o.n && room() >= o.eggs);
    if (!pick()) { log(`Vouchers guardados: só cabem ${room()} ovos e nenhum voucher cabe nesse espaço.`); return; }
    ctx.busy = true;
    try {
      SCENE.ui.setOverlayMode(28);                                   // UiMode.EGG_GACHA
      await sleep(1500);
      const h = SCENE.ui.getHandler();
      if (!h || typeof h.setGachaCursor !== "function") { log("Não consegui abrir a máquina de ovos."); return; }
      // lendário do dia: o ícone da máquina usa o id da espécie como nome do quadro
      let legId = 0, have = false;
      try { legId = parseInt(String(h.gachaInfoContainers[1].getAt(1).frame?.name || ""), 10) || 0; } catch {}
      try { have = !!legId && BigInt(gd.dexData?.[legId]?.caughtAttr || 0) > 0n; } catch {}
      const legName = legId ? `espécie nº ${legId}` : "?";
      const machine = legId && !have ? 1 : 2;
      log(machine === 1 ? `Máquina de ovos: lendário do dia (${legName}) ainda não temos; usando a máquina de lendário.` : `Máquina de ovos: ${legId ? `já temos o lendário do dia (${legName})` : "não achei o lendário do dia"}; usando a máquina de shiny.`);
      h.setGachaCursor(machine); await sleep(500);
      let eggs = 0, guard = 0;
      while (guard++ < 40 && S.running) {
        const o = pick(); if (!o) break;
        const before = vc[o.v] || 0;
        h.setCursor(o.c); await sleep(300);
        h.processInput(5);                                           // Button.ACTION
        await sleep(400);
        if ((vc[o.v] || 0) >= before) { log(`A máquina recusou o voucher ${o.nm}; parando.`); break; }
        eggs += o.eggs;
        // animação: ACTION acelera; no resumo, ACTION fecha
        const t0 = Date.now();
        while (Date.now() - t0 < 40000) {
          if (h.transitioning) h.processInput(5);
          else if (h.eggGachaSummaryContainer?.visible) { if (h.summaryFinished) h.processInput(5); }
          else break;
          await sleep(500);
        }
        await sleep(600);
      }
      log(`Máquina de ovos: ${eggs} ovo(s) novo(s). Sobrou: ${vc[0] || 0} comum, ${vc[1] || 0} Plus, ${vc[2] || 0} Premium, ${vc[3] || 0} Dourado. Ovos guardados: ${gd.eggs?.length || 0}/${EGG_MAX}.`);
      h.processInput(6);                                             // Button.CANCEL: volta pra tela anterior
      await sleep(800);
    } catch (err) { console.warn(err); log("Erro na máquina de ovos; seguindo."); }
    finally { ctx.busy = false; }
  }
  async function autoBuildTeam() {
    ctx.busy = true;
    try {
      ctx.starterTries++;
      const h = SCENE.ui.getHandler();
      if (!Array.isArray(h?.filteredStarterIds)) { stopBot("Não achei a tela de iniciais pra montar o time."); return; }
      try { h.resetFilters(); } catch {}
      await sleep(400);
      const gd = SCENE.gameData;
      const ownedIds = () => (h.filteredStarterIds || []).filter(id => gd.dexData[id]?.caughtAttr && gd.starterData[id]);
      let budget = 10; try { budget = h.valueLimitLabel ? parseInt(String(h.valueLimitLabel.text).split("/")[1]) || 10 : 10; } catch {}
      const rnd = Math.random();
      let plan = planTeam(ownedIds(), budget, rnd);
      if (!plan) { stopBot("Não consegui escolher um time. Grave o time (botão 'Gravar time')."); return; }
      if (CONFIG.gastarDoces) { try { await spendCandies(h, plan.team.map(x => x.id)); } catch (e) { log(`Doces: parei de gastar (${e && e.message || e}).`); try { await waitMode(m => m === "STARTER_SELECT", 3000); } catch {} } plan = planTeam(ownedIds(), budget, rnd) || plan; }
      // limpa o time que já estiver montado
      try { while ((h.partyStarterIds || []).length) { h.popPartyStarter(h.partyStarterIds.length - 1); await sleep(150); } } catch {}
      const names = [];
      for (const x of plan.team) {
        if (!selectStarter(h, x.id)) { log(`Não achei ${x.id} na grade.`); continue; }
        let nm = h.starterContainers?.[h.cursor]?.species?.name || String(x.id);
        let notes = ""; try { notes = prepareStarter(h, x.id); } catch (e) { console.warn(e); }
        names.push(notes ? `${nm} (${notes})` : nm);
        try { h.openPokemonMenu(); } catch (e) { console.warn(e); continue; }
        await optionHandler(0);                                        // "Adicionar ao time"
        await waitMode(m => m === "STARTER_SELECT", 3000);
        await sleep(300);
      }
      const got = (h.partyStarterIds || []).length;
      log(`Time montado sozinho: ${names.join(", ")} (${got}/${plan.team.length}${plan.team.some(x => x.inv > 0) ? `, investindo em ${plan.team.filter(x => x.inv > 0).length} caro(s)` : ""}, sorte ${Math.min(14, plan.team.reduce((a, x) => a + (x.luck || 0), 0))}, nota ${Math.round(plan.v)}${plan.bestV ? ` de ${Math.round(plan.bestV)}, sorteado entre ${plan.pool}` : ""}).`);
      if (!got) { stopBot("Não consegui adicionar o time. Grave o time (botão 'Gravar time') ou desligue o time automático."); return; }
      await press("SUBMIT");
    } finally { ctx.busy = false; }
  }

  // ---------------- seleção de iniciais ----------------
  function fireRaw(type, r) { fireKey(type, [r.k, r.key, r.code]); }
  async function buildTeam() {
    ctx.busy = true;
    try {
      ctx.starterTries++;
      const rec = load("teamRec", null);
      if (!rec || !rec.length) { stopBot("Grave o time primeiro: botão 'Gravar time' no painel."); return; }
      log(`Montando o time (${rec.length} teclas gravadas)...`);
      for (const r of rec) {
        await sleep(Math.min(2000, Math.max(350, r.gap || 400)));
        if (getMode() !== "STARTER_SELECT" && getMode() !== "OPTION_SELECT") { log("Saí da tela de seleção no meio da gravação."); return; }
        fireRaw("keydown", r); await sleep(rand(55, 110)); fireRaw("keyup", r);
      }
      await sleep(800);
      if (sceneOK()) {
        try {
          const ids = SCENE.ui.getHandler()?.partyStarterIds;
          if (Array.isArray(ids)) {
            if (!ids.includes(CONFIG.alvoIdEspecie)) { stopBot("O time montado não tem o alvo. Grave o time de novo."); return; }
            log(`Time conferido: ${ids.length} Pokémon, alvo incluído.`);
          }
        } catch {}
      }
      await press("SUBMIT");          // começa a run (o CONFIRM é respondido pelo loop)
    } finally {
      ctx.busy = false;
    }
  }

  // ---------------- gravação do time ----------------
  let recording = null;
  function startRecording() {
    S.running = false; S.pauseReason = "Gravando o time..."; persist();
    recording = { keys: [], last: 0 };
    log("GRAVANDO: vá em Novo Jogo até a seleção de Pokémon, monte o time só com o teclado e aperte Enter no fim.");
  }
  function recordKey(e) {
    const mode = getMode();
    if (e.repeat || [16, 17, 18, 91, 119].includes(e.keyCode)) return;
    if (mode !== "STARTER_SELECT" && !(mode === "OPTION_SELECT" && recording.keys.length)) return;
    if (e.keyCode === 13 && mode === "STARTER_SELECT") {
      save("teamRec", recording.keys);
      log(`Gravação salva (${recording.keys.length} teclas). Confirme o time, volte pro título e aperte Iniciar.`);
      recording = null; S.pauseReason = "Time gravado."; persist();
      return;
    }
    const now = Date.now();
    recording.keys.push({ k: e.keyCode, key: e.key, code: e.code, gap: recording.last ? now - recording.last : 1500 });
    recording.last = now;
  }

  // ---------------- captura ----------------
  const BALL_MULT = { 0: 1, 1: 1.5, 2: 2, 3: 3, 4: 255 };
  const STATUS_MULT = { 1: 1.5, 2: 1.5, 3: 1.5, 6: 1.5, 4: 2.5, 5: 2.5 };
  const SLEEP_PARA_MOVES = ["spore", "sleep powder", "hypnosis", "sing", "lovely kiss", "grass whistle", "dark void", "thunder wave", "stun spore", "glare"];
  // Mesma fórmula do jogo (gen 6), sem contar captura crítica.
  function catchChance(e, ball) {
    if (ball === 4) return 1;
    const m3 = 3 * e.getMaxHp(), h2 = 2 * e.hp;
    const st = e.status?.effect ? (STATUS_MULT[e.status.effect] || 1) : 1;
    const rate = Math.round(((m3 - h2) * e.species.catchRate * BALL_MULT[ball]) / m3 * st);
    if (rate >= 255) return 1;
    const shake = Math.round(65536 / Math.pow(255 / Math.max(1, rate), 0.1875));
    return Math.pow(Math.min(1, shake / 65536), 4);
  }
  // Quantos golpes um ataque múltiplo dá em média (o jogo simula só 1 acerto). 2-5 golpes = 3.1; Skill Link = 5.
  function hitsOf(pokemon, mv) {
    try {
      const a = mv.getAttrs ? mv.getAttrs("MultiHitAttr")[0] : null;
      if (!a) return 1;
      const t = a.multiHitType ?? a.intrinsicMultiHitType ?? 1;
      const skill = hasAb(pokemon, 92);                          // Skill Link
      if (t === 0) return 2;
      if (t === 1) return skill ? 5 : 3.1;
      if (t === 2) return 3;
      if (t === 3) return skill ? 10 : 6;
      if (t === 4) { try { return SCENE.getPlayerParty().filter(p => !p.isFainted()).length; } catch { return 3; } }
    } catch {}
    return 1;
  }
  // O simulador do jogo usa sempre o dano MÁXIMO (rolagem 100%); o dano real varia de 85% a 100%.
  // Nosso golpe: conta com ~90% (não acha que "mata em 1" quando depende de sorte). Golpe do inimigo: conta com 100% (pior caso).
  // v0.24.18 (log 23: Moonblast "~478, mata em 1" no Haxorus chefe da onda 140 tirou só 70): o jogo corta o dano no fim
  // da barra atual do chefe (calculateBossSegmentDamage em utils/damage.ts); só passa barras extras com dano >= barra x 2^n.
  function bossCap(e, dmg) {
    try {
      if (!dmg || !e.bossSegments || !e.isBoss?.() || e.isPlayer?.()) return dmg;
      const segHp = e.getMaxHp() / e.bossSegments, idx = e.bossSegmentIndex ?? (Math.ceil(e.hp / segHp) - 1);
      if (idx <= 0) return dmg;
      const minSeg = SCENE.currentBattle?.isClassicFinalBoss && !e.formIndex ? 1 : 0;
      const thr = segHp * idx, left = dmg - (e.hp - Math.round(thr));
      if (left <= 0) return dmg;
      const by = Math.min(Math.max(Math.floor(Math.log2(left / segHp)), 0), idx - minSeg);
      return Math.max(1, Math.floor(e.hp - thr + segHp * by));
    } catch { return dmg; }
  }
  function simDamage(e, pokemon, mv, roll) {
    // golpe de crítico garantido (Flower Trick, Wicked Blow, Surging Strikes...): simula já com crítico
    let crit = false; try { crit = !!mv.hasAttr && mv.hasAttr("CritOnlyAttr"); } catch {}
    if (roll === undefined) { let pl = false; try { pl = !!(e.isPlayer && e.isPlayer()); } catch {} roll = pl ? 1 : 0.9; }
    // v0.22.5: Fissure/Sheer Cold/Guillotine/Horn Drill falham contra chefe (isBossImmune) e contra nível maior (log 15/12: Fissure no Eternatus)
    try { if (mv.hasAttr && mv.hasAttr("OneHitKOAttr") && (e.isBoss?.() || (e.level || 0) > (pokemon.level || 0))) return 0; } catch {}
    try { const r = e.getAttackDamage({ source: pokemon, move: mv, simulated: true, isCritical: crit }); return r && !r.cancelled ? bossCap(e, Math.floor((r.damage || 0) * roll) * hitsOf(pokemon, mv)) : 0; } catch { return null; }
  }
  // Efeito extra do golpe (lido dos atributos do próprio golpe, vale pra golpes exclusivos também):
  // chance de status/flinch, dreno de vida, recuo, crítico alto, golpes que se sacrificam, ataque atrasado...
  function fxMult(me, e, mv, dmg, kos) {
    if (banned(mv)) return 0;
    const has = n => { try { return !!mv.hasAttr && mv.hasAttr(n); } catch { return false; } };
    const c = mv.chance > 0 ? mv.chance / 100 : 0;
    const maxHp = (() => { try { return me.getMaxHp(); } catch { return me.hp || 1; } })();
    let m = 1;
    if (!kos) {
      if (has("StatusEffectAttr") && !e.status?.effect) m += 0.3 * c;
      if (has("FlinchAttr")) { try { if (outspeeds(me, e)) m += 0.3 * c; } catch {} }
      if (has("ConfuseAttr")) m += 0.1 * c;
      if (has("HighCritAttr")) m += 0.06;
      if (has("TrapAttr") && e.isBoss?.()) m += 0.05;
      if (has("SuppressAbilitiesAttr") && e.isBoss?.()) m += 0.05;
    }
    if (has("DelayedAttackAttr")) {                              // Future Sight/Doom Desire: só acerta 2 turnos depois
      const key = e.getBattlerIndex?.() ?? 0;
      const last = (ctx.delayed || {})[key];
      if (last !== undefined && (SCENE.currentBattle?.turn ?? 0) - last < 3) return 0;   // já tem um vindo: falharia
      m *= 0.3;
    }
    if (has("HitHealAttr")) m += 0.3 * (1 - me.hp / maxHp);           // Giga Drain, Drain Punch...: vale mais machucado
    if (has("RecoilAttr")) m -= me.hp <= dmg * 0.34 ? 0.5 : 0.1;       // recuo que derrubaria quem usa pesa muito
    if (has("SacrificialAttr") || has("SacrificialFullRestoreAttr")) m *= me.hp / maxHp < 0.25 ? 1 : 0.15;
    else if (has("HalfSacrificialAttr")) m *= 0.6;
    return Math.max(0.05, m);
  }
  // Golpe que causa dano sem derrotar (False Swipe sempre serve, deixa com 1 de vida)
  function bestSafeHit(e, me, moves, isFalseSwipe) {
    let best = null;
    for (const x of moves) {
      if (!x.mv || x.mv.category === 2) continue;
      const d = simDamage(e, me, x.mv, 1);                         // dano máximo: nunca derrubar sem querer
      if (d === null || d <= 0) continue;
      if (hitsOf(me, x.mv) > 1 && !isFalseSwipe(x.mv)) continue;   // golpe múltiplo varia demais pra enfraquecer
      if (isFalseSwipe(x.mv) && e.hp > 1) { const fd = Math.min(d, e.hp - 1); if (!best || !best.fs || fd > best.d) best = { i: x.i, d: fd, fs: true }; continue; }
      if (best?.fs) continue;
      if (d * 1.3 < e.hp && (!best || d > best.d)) best = { i: x.i, d };
    }
    return best;
  }
  // Decide: jogar bola, usar golpe que não derrota (enfraquecer), ou dormir/paralisar.
  function catchPlan() {
    if (!CONFIG.capturarNovos || !sceneOK()) return null;
    try {
      const b = SCENE.currentBattle;
      if (!b || b.battleType !== 0 || b.trainer) return null; // só selvagem
      // v0.22.5 (log 15/12, onda 200): tentou capturar o E-Max Eternatus e perdeu 2 Pokémon enfraquecendo. Chefe final: só luta.
      try { if (SCENE.gameMode?.isBattleClassicFinalBoss?.(b.waveIndex)) return null; } catch {}
      // v0.25.2 (laboratório: 65 mil bolas recusadas na onda 192): no bioma End (191-199) o jogo não deixa jogar bola em
      // espécie nova e o turno não passa. E a essa altura quem entra não alcança mais o nível do time.
      if (CONFIG.modoDeJogo === "classico" && b.waveIndex > 190) return null;
      if (ctx.noBallWave === b.waveIndex) return null;
      const enemies = SCENE.getEnemyField().filter(p => p && p.isActive(true));
      if (enemies.length !== 1) return null;                 // não dá pra capturar com 2 inimigos
      const e = enemies[0];
      const dex = SCENE.gameData.dexData[e.species.speciesId];
      // Shiny: vale capturar se ainda não temos esse shiny (ou essa variante de cor)
      let newShiny = false;
      try {
        if (CONFIG.capturarShiny && (e.isShiny?.() || e.shiny)) {
          const ca = BigInt(dex?.caughtAttr || 0n), v = BigInt(e.variant || 0);
          newShiny = !(ca & 2n) || !(ca & (16n << v));             // DexAttr.SHINY = 2, variantes 16/32/64
        }
      } catch {}
      const owned = !!(dex && dex.caughtAttr && !newShiny);
      ctx.catchFill = false;
      if (!CONFIG.focoEmVencer) {
        // Já temos a espécie: depois da fase de time enxuto, ainda captura pra completar o time (vaga livre e forte o bastante)
        ctx.catchFill = false;
        if (dex && dex.caughtAttr && !newShiny) {
          const alive = SCENE.getPlayerParty().filter(p => !p.isFainted());
          if (!CONFIG.completarTime || (b.waveIndex || 0) < CONFIG.timeEnxutoAteOnda || SCENE.getPlayerParty().length >= 6 || !alive.length) return null;
          const avg = alive.reduce((a, p) => a + statSum(p), 0) / alive.length;
          if (statSum(e) < avg * 0.9) return null;
          ctx.catchFill = true;
        }
      }
      // Raro: lendário, sub-lendário, mítico ou taxa de captura muito baixa → nunca derrota sem gastar as bolas
      const sp = e.species || {};
      const rare = newShiny || !owned && !!(sp.legendary || sp.subLegendary || sp.mythical || (sp.catchRate || 255) <= CONFIG.taxaRara);
      if (!rare && ctx.ballsThisWave >= CONFIG.maxBolasPorOnda) return null;
      if (ctx.ballFailWave === ctx.wave) return null;            // menu de bola não abriu: não insiste
      // log 13/12 (onda 100): jogou 6 bolas de ~15% num Magnezone chefe enquanto ele derrubava 5 do time.
      // Quem não é raro: chefe não se captura (luta), e se alguém do time já caiu nesta onda, para de jogar bola.
      // Raro: continua tentando, mas para se já perdeu 2 ou mais nesta onda.
      {
        const faintedNow = SCENE.getPlayerParty().filter(p => p.isFainted()).length;
        if (ctx.faintWave !== ctx.wave) { ctx.faintWave = ctx.wave; ctx.faintStart = faintedNow; }
        const lost = faintedNow - (ctx.faintStart || 0);
        const bossNotRare = !rare && e.isBoss?.();
        if (lost >= 1) { ctx.catchFaints = lost; ctx.catchFaintWave = ctx.wave; }
        if (bossNotRare || lost >= (rare ? 2 : 1)) {
          if (!ctx.stopCatchLogged) { ctx.stopCatchLogged = true; log(bossNotRare ? `${e.name} é chefe e não é raro: vou lutar em vez de capturar.` : `${e.name}: já perdi ${lost} Pokémon tentando capturar; vou lutar.`); }
          return null;
        }
      }
      if (CONFIG.focoEmVencer) {
        // pensa antes de capturar: só se agrega ao time (vale pra novo, raro e shiny também)
        const fit = teamFit(e, b.waveIndex || 0, owned);
        if (!fit.ok) {
          if (!ctx.leanLogged && !owned) { ctx.leanLogged = true; log(`${e.name}: não vou capturar (${fit.why}).`); }
          return null;
        }
        ctx.catchFill = owned;
        if (!ctx.fitLogged) { ctx.fitLogged = true; log(`${e.name} agrega ao time (${fit.why}).`); }
      } else {
        // Time enxuto: com vaga, quem é capturado entra no time e divide o XP. Só vale se ele for forte pro time.
        if (!rare) {
          const party = SCENE.getPlayerParty().filter(p => !p.isFainted());
          if (SCENE.getPlayerParty().length < 6 && party.length) {
            const avg = party.reduce((a, p) => a + statSum(p), 0) / party.length;
            const need = (b.waveIndex || 0) < CONFIG.timeEnxutoAteOnda ? 0.95 : 0.8;
            if (statSum(e) < avg * need) {
              if (!ctx.leanLogged) { ctx.leanLogged = true; log(`${e.name} é fraco pro time (${statSum(e)} x média ${Math.round(avg)}); não vou capturar pra não dividir o XP.`); }
              return null;
            }
          }
        }
      }
      const counts = SCENE.pokeballCounts || {};
      const have = CONFIG.ordemDasPokebolas.filter(pb => counts[pb] > 0);
      if (!have.length) { if (rare && !ctx.noBallLogged) { ctx.noBallLogged = true; log(`${e.name} é raro, mas acabaram as bolas.`); } return null; }
      // Master Ball: só em lendário/mítico/sub-lendário que ainda não temos
      if (CONFIG.masterBallEmLendario && (sp.legendary || sp.subLegendary || sp.mythical) && counts[4] > 0 && !e.isBoss?.())
        return { type: "ball", ball: 4, name: e.name, p: 1, why: "master" };
      // melhor bola disponível (maior multiplicador, sem Master Ball)
      const bestBall = have.reduce((a, b) => (BALL_MULT[b] > BALL_MULT[a] ? b : a));

      const me = SCENE.getPlayerField()[0];
      const moves = me ? me.getMoveset().map((pm, i) => ({ i, pm, mv: pm?.getMove() })).filter(x => {
        try { return x.pm && x.pm.isUsable(me, false, true)[0]; } catch { return !!x.pm; }
      }) : [];
      const isBossShielded = e.isBoss() && e.bossSegmentIndex >= 1;
      // Chefe com escudo: luta normal (golpe mais forte) até sobrar só a última barra
      if (isBossShielded) return null;

      const maxHp = e.getMaxHp();
      const hpRatio = e.hp / maxHp;
      const stMove = moves.find(x => SLEEP_PARA_MOVES.includes((x.mv?.name || "").toLowerCase()));
      const isFalseSwipe = mv => /false swipe|hold back/i.test(mv?.name || "");
      // Chance na situação atual com uma bola, e a melhor chance que dá pra alcançar (1 de vida + status)
      const chanceAt = (ball, hp, status) => catchChance({ getMaxHp: () => maxHp, hp, species: e.species, status: status ? { effect: status } : e.status }, ball);
      const pMax = chanceAt(bestBall, 1, e.status?.effect || (stMove ? (/thunder wave|stun spore|glare/i.test(stMove.mv?.name || "") ? 3 : 4) : 0));
      // Meta: o mínimo configurado, mas nunca acima do que é possível (espécies difíceis têm teto baixo)
      const goal = Math.min(CONFIG.chanceMinimaCaptura, pMax * 0.8);
      // bola mais barata que já bate a meta; senão a melhor
      const pickBall = () => {
        const ok = have.filter(b => chanceAt(b, e.hp) >= goal).sort((a, b) => BALL_MULT[a] - BALL_MULT[b]);
        return ok.length ? ok[0] : bestBall;
      };
      let ball = pickBall();
      let p = catchChance(e, ball);
      ctx.catchTarget = e;
      if (!ctx.catchLogged) {
        ctx.catchLogged = true;
        log(`Captura de ${e.name}: chance agora ~${Math.round(p * 100)}%, máxima possível ~${Math.round(pMax * 100)}%, meta ${Math.round(goal * 100)}%.`);
      }
      const throwBall = why => ({ type: "ball", ball, name: e.name, p, why });
      // chance quase nula (~3%, ex.: Regirock) e o inimigo está derrubando o time: tenta 2 bolas e depois luta
      { let td = 99; try { const th = threatOf(e, me); td = th > 0 ? Math.ceil(me.hp / th) : 99; } catch {}
        if (pMax < 0.1 && td <= 2 && ctx.ballsThisWave >= 2) {
          if (!ctx.hopelessLogged) { ctx.hopelessLogged = true; log(`${e.name}: chance de captura muito baixa (~${Math.round(pMax * 100)}%) e está derrubando o time; vou lutar.`); }
          return null;
        } }
      // v0.24.12 (log 19, ondas 42-47: 5 bolas de ~21% num Cramorant, Fezandipiti caiu, gastou tudo em revive e a run
      // morreu na 47): quem não é raro só é capturado com chance máxima de 20%+ e com quem está em campo acima da metade da vida; no máximo 3 bolas por onda
      if (!rare && (pMax < 0.2 || (me && me.hp < me.getMaxHp() * 0.5))) {
        if (!ctx.hopelessLogged) { ctx.hopelessLogged = true; log(pMax < 0.2 ? `${e.name}: chance máxima de captura baixa (~${Math.round(pMax * 100)}%) e não é raro; vou lutar.` : `${e.name}: não é raro e ${me.name} está com menos da metade da vida; vou lutar em vez de capturar.`); }
        return null;
      }
      if (!rare && ctx.ballsThisWave >= 3) return null;
      if (p >= goal || hpRatio <= 0.1) return throwBall("meta");
      if (rare && !ctx.rareLogged) { ctx.rareLogged = true; log(`${e.name}${newShiny ? " (SHINY)" : ""} é raro: não vou derrotar antes de gastar as bolas.`); }

      // Segurança: se o inimigo derruba o Pokémon em campo em 2 golpes ou menos, não fica muito tempo enfraquecendo.
      let tDie = 99;
      try { const th = threatOf(e, me); tDie = th > 0 ? Math.ceil(me.hp / th) : 99; } catch {}
      if (tDie <= 2) {
        ball = bestBall; p = catchChance(e, ball);
        // vale tentar se já está perto do possível, ou se a espécie é difícil mesmo
        if (rare || p >= Math.min(0.25, pMax * 0.6) || (hpRatio <= 0.35 && p >= 0.08)) {
          // raro e perigoso: um golpe seguro forte primeiro se ainda aguentamos 2 golpes; senão bola direto
          if (rare && tDie === 2 && ctx.riskyHits < 1) {
            const h = bestSafeHit(e, me, moves, isFalseSwipe);
            if (h && h.d >= maxHp * 0.25) { ctx.riskyHits++; return { type: "move", slot: h.i, name: e.name, why: "enfraquecer (rápido)" }; }
          }
          return throwBall("perigo");
        }
        if (tDie === 2 && ctx.riskyHits < 1) {
          const h = bestSafeHit(e, me, moves, isFalseSwipe);
          if (h && h.d >= maxHp * 0.25) { ctx.riskyHits++; return { type: "move", slot: h.i, name: e.name, why: "enfraquecer (rápido)" }; }
        }
        if (!ctx.unsafeLogged) { ctx.unsafeLogged = true; log(`${e.name} é perigoso demais pra enfraquecer; lutando normalmente.`); }
        return null;
      }

      // dormir/paralisar se ainda não tem status
      if (!e.status?.effect && stMove && ctx.statusTries < 2) {
        ctx.statusTries++; return { type: "move", slot: stMove.i, name: e.name, why: "status" };
      }
      // Enfraquecer só se o golpe melhora a chance de verdade; senão joga a bola
      const hit = bestSafeHit(e, me, moves, isFalseSwipe);
      if (hit) {
        const pAfter = chanceAt(bestBall, Math.max(1, e.hp - hit.d));
        if (pAfter - catchChance(e, bestBall) >= 0.03 || hit.fs) return { type: "move", slot: hit.i, name: e.name, why: "enfraquecer" };
      }
      ball = bestBall; p = catchChance(e, ball);
      return throwBall("sem como melhorar"); // não dá pra enfraquecer mais sem derrotar
    } catch (err) { console.warn(err); }
    return null;
  }

  // Time cheio após captura: solta o membro mais fraco se o capturado for claramente melhor (nunca o alvo).
  const statSum = p => { try { return (p.stats || []).reduce((a, b) => a + b, 0) || p.getSpeciesForm().baseTotal; } catch { return 0; } };
  // Nota do time: força + cobertura ofensiva (tipos que o time acerta super efetivo) + defesa (evita 3+ fracos ao mesmo tipo)
  function teamScore(team, normLv = 0) {
    let pow = 0; const atkTypes = new Set();
    for (const p of team) {
      pow += normLv ? statSum(p) * normLv / Math.max(1, p.level || normLv) : statSum(p);   // v0.24.11: mesma régua de nível
      try { for (const pm of p.getMoveset()) { const mv = pm?.getMove(); if (mv && mv.category !== 2 && mv.power > 0) atkTypes.add(mv.type); } } catch {}
    }
    const abOf = p => { const r = []; try { r.push(p.getAbility()?.id); } catch {} try { if (p.hasPassive?.()) r.push(p.getPassiveAbility()?.id); } catch {} return r; };
    return pow * synergy(team.map(p => ({ types: typesOf(p), abs: abOf(p), phys: (baseOf(p)[1] || 0) >= (baseOf(p)[3] || 0) })), atkTypes);
  }
  // v0.25 (Leo, 26/12: "pensar nos Pokémon como um conjunto, times com boa sinergia"): nota do conjunto, perto de 1.
  // Conta: tipos que o time bate com vantagem, se a fraqueza de cada um é coberta por um parceiro que resiste, fraqueza
  // empilhada, mistura de físico e especial, clima/terreno que ajuda um parceiro, e resposta pro Eternatus.
  const COMBOS = [
    { on: [2], types: [10], abs: [33, 44, 93] },            // Drizzle: Água, Swift Swim, Rain Dish, Hydration
    { on: [70, 288], types: [9], abs: [34, 94, 102] },      // Drought/Orichalcum Pulse: Fogo, Chlorophyll, Solar Power, Leaf Guard
    { on: [45, 245], types: [5], abs: [146, 159, 8] },      // Sand Stream/Sand Spit: Pedra, Sand Rush, Sand Force, Sand Veil
    { on: [117], types: [14], abs: [202, 81, 115] },        // Snow Warning: Gelo, Slush Rush, Snow Cloak, Ice Body
    { on: [226, 289], types: [12], abs: [207, 281] },       // Electric Surge/Hadron Engine: Elétrico, Surge Surfer, Quark Drive
    { on: [229], types: [11], abs: [179] },                 // Grassy Surge: Planta, Grass Pelt
    { on: [227], types: [13], abs: [] },                    // Psychic Surge: Psíquico
  ];
  function synergy(ms, atkTypes) {
    if (!ms.length) return 1;
    const atk = [...atkTypes].filter(a => TYPE_CHART[a]);
    let cov = 0; for (let d = 0; d < 18; d++) if (atk.some(a => effVs(a, [d]) > 1)) cov++;
    let weakN = 0, coverN = 0, stacked = 0;
    for (let a = 0; a < 18; a++) {
      const ef = ms.map(m => effVs(a, m.types)), w = ef.filter(x => x > 1).length, r = ef.filter(x => x < 1).length;
      weakN += w; if (r) coverN += w;                       // fraqueza coberta: tem pra quem trocar
      if (w >= 2 && w > r) stacked += w - Math.max(1, r);
    }
    let combo = 0;
    for (const c of COMBOS) ms.forEach((m, i) => { if (m.abs.some(x => c.on.includes(x))) combo += ms.filter((o, j) => j !== i && (o.types.some(t => c.types.includes(t)) || o.abs.some(x => c.abs.includes(x)))).length; });
    const mix = ms.some(m => m.phys) && ms.some(m => !m.phys) ? 0.03 : 0;
    const has = t => ms.some(m => m.types.includes(t));
    const eter = (has(8) ? 0.03 : 0) + (has(17) ? 0.03 : 0) + ([4, 13, 14, 15].some(t => atk.includes(t)) ? 0.03 : 0) + (atk.includes(14) ? 0.03 : 0);
    return 0.8 + 0.25 * cov / 18 + 0.15 * (weakN ? coverN / weakN : 1) - 0.03 * stacked + Math.min(0.08, 0.04 * combo) + mix + eter;
  }
  // Foco em vencer: o Pokémon só vale a captura se deixar o time melhor.
  // Time cheio: precisa existir uma troca que melhore a nota do time em 5%+ (releaseTarget).
  // Com vaga: ele entra e divide o XP, então a nota média por Pokémon (força, cobertura de tipos,
  // resistências, fraquezas empilhadas) não pode cair: antes da onda 40 tem que subir; depois, cair no máximo 10%.
  function teamFit(e, wave, owned) {
    const party = SCENE.getPlayerParty();
    const alive = party.filter(p => !p.isFainted());
    if (!alive.length) return { ok: false, why: "time sem ninguém de pé" };
    if (party.length >= 6) {
      const old = ctx.catchTarget; ctx.catchTarget = e;
      let r = -1; try { r = releaseTarget(); } finally { ctx.catchTarget = old; }
      return r >= 0 ? { ok: true, why: `substitui ${party[r].name}` } : { ok: false, why: "time cheio e nenhuma troca melhora o time" };
    }
    // v0.24.18 (Leo: "a sorte ajuda muito durante a run"): shiny com vaga entra pela sorte, mesmo fraco ou repetido
    let eLuck = 0; try { eLuck = e.isShiny?.() ? (e.getLuck ? e.getLuck() : (e.variant || 0) + 1) : 0; } catch {}
    if (eLuck > 0) return { ok: true, why: `shiny: +${eLuck} de sorte pro time` };
    // v0.24.18 (log 23: pegou um 2º Liepard na onda 41 com a nota média caindo 631 → 601): espécie repetida não entra
    const sid = x => { try { return x.species?.getRootSpeciesId?.() ?? x.species?.speciesId; } catch { return undefined; } };
    if (sid(e) !== undefined && party.some(p => sid(p) === sid(e))) return { ok: false, why: "já tem essa espécie no time" };
    if (owned && (!CONFIG.completarTime || wave < CONFIG.timeEnxutoAteOnda)) return { ok: false, why: "já temos e o time ainda está na fase enxuta" };
    // v0.24.11 (log 18: duas runs inteiras com 2-3 Pokémon, recusou 66 capturas por "fraco"): o selvagem vem 8-10
    // níveis abaixo, então comparar os status atuais sempre perdia. Agora compara como se estivessem no mesmo nível.
    const early = wave < CONFIG.timeEnxutoAteOnda;
    // v0.24.12 (log 19: a run seguinte já tinha 6 Pokémon na onda 45, todos atrasados): na fase enxuta volta a
    // comparar os status atuais (é o que segura o time pequeno); a régua de mesmo nível só vale depois dela
    const lv = Math.round(alive.reduce((a, p) => a + (p.level || 1), 0) / alive.length);
    const norm = p => early ? statSum(p) : statSum(p) * lv / Math.max(1, p.level || lv);
    const avg = alive.reduce((a, p) => a + norm(p), 0) / alive.length;
    const small = !early && party.length < 4;      // depois da fase enxuta, time pequeno demais não aguenta as lutas fixas
    const minF = early ? 0.95 : small ? 0.7 : 0.85;
    if (norm(e) < avg * minF) return { ok: false, why: `fraco (${Math.round(norm(e))} x média ${Math.round(avg)} no mesmo nível)` };
    const per = t => teamScore(t, early ? 0 : lv) / t.length;
    const before = per(alive), after = per(alive.concat([e]));
    const need = early ? 1.0 : small ? 0.75 : 0.9;
    if (after < before * need) return { ok: false, why: `não melhora o time (nota média ${Math.round(after)} x ${Math.round(before)})` };
    return { ok: true, why: `nota média ${Math.round(before)} → ${Math.round(after)}` };
  }
  function releaseTarget() {
    const c = ctx.catchTarget;
    if (!sceneOK() || !c) return -1;
    const party = SCENE.getPlayerParty();
    if (CONFIG.montarTimeBalanceado) {
      const luck = p => { try { return CONFIG.pesoSorte * (p.getLuck ? p.getLuck() : 0); } catch { return 0; } };
      const sc = team => teamScore(team) * (1 + team.reduce((a, p) => a + luck(p), 0) / 6);
      // v0.25.2 (laboratório: 1.103 recusas em 12 runs, e as derrotas na 190 tinham Sunflora, Hypno e Ambipom no time): o
      // selvagem vem uns 20% abaixo no nível e alcança o time em ~10 ondas. Compara no mesmo nível, com um desconto pelo
      // atraso; perto das lutas fixas não dá tempo de alcançar, então o atraso conta inteiro.
      const wv = SCENE.currentBattle?.waveIndex || 0;
      const lv = Math.max(1, Math.round(party.reduce((a, p) => a + (p.level || 1), 0) / party.length));
      const left = Math.min(...[...KEY_WAVES].filter(k => k > wv && k >= 95), 200) - wv;
      const lag = Math.max(0, 1 - (c.level || lv) / lv) * (left <= 5 || wv >= 172 ? 1 : left <= 12 ? 0.6 : 0.35) / party.length;
      const old = CONFIG.focoEmVencer && wv >= CONFIG.timeEnxutoAteOnda ? lv : 0;
      const scN = team => teamScore(team, old) * (1 + team.reduce((a, p) => a + luck(p), 0) / 6) * (old && team.includes(c) ? 1 - lag : 1);
      const base = old ? scN(party) : sc(party);
      let bestI = -1, bestV = base * (old ? 1.03 : 1.05);        // só troca se o time melhorar
      party.forEach((p, i) => {
        if (!CONFIG.focoEmVencer && (isTarget(p) || isTarget({ name: p.species?.name }))) return;
        const v = (old ? scN : sc)(party.map((q, j) => (j === i ? c : q)));
        if (v > bestV) { bestV = v; bestI = i; }
      });
      return bestI;
    }
    let worst = -1;
    // Shiny dá sorte (melhores recompensas): cada ponto de sorte vale +10% na comparação, pra não soltar shiny à toa
    const luckOf = p => { try { return p.getLuck ? p.getLuck() : 0; } catch { return 0; } };
    const keepVal = p => statSum(p) * (1 + CONFIG.pesoSorte * luckOf(p));
    party.forEach((p, i) => {
      if (!CONFIG.focoEmVencer && (isTarget(p) || isTarget({ name: p.species?.name }))) return;
      if (worst < 0 || keepVal(p) < keepVal(party[worst])) worst = i;
    });
    if (worst < 0) return -1;
    // Pra o Eternatus: Aço (aguenta Sludge Bomb) e Fada (aguenta Eternabeam) valem mais se o time não tem
    let need = 1.1;
    try {
      const lacks = t => isType(c, t) && !party.some(p => isType(p, t));
      if (lacks(T.STEEL) || lacks(T.FAIRY)) need = 0.9;
    } catch {}
    return statSum(c) * (1 + CONFIG.pesoSorte * luckOf(c)) > keepVal(party[worst]) * need ? worst : -1;
  }

  // Troca só quando o Pokémon em campo não tem nenhum golpe que cause dano (ex.: imunidade), uma vez por onda.
  function needSwitch() {
    if (!sceneOK() || ctx.switchedWave === ctx.wave) return false;
    try {
      if (SCENE.currentBattle?.double) return false;
      const enemies = SCENE.getEnemyField().filter(e => e && !e.isFainted());
      const best = p => Math.max(0, ...p.getMoveset().filter(pm => { try { return pm.isUsable(p, false, true)[0]; } catch { return true; } })
        .map(pm => evalMove(p, pm.getMove(), enemies)));
      const me = SCENE.getPlayerField()[0];
      if (!me || best(me) > 0) return false;
      return SCENE.getPlayerParty().some((p, i) => i > 0 && !p.isFainted() && best(p) > 0);
    } catch { return false; }
  }

  // ---------------- estratégia de batalha (1x1) ----------------
  // Efeitos de atributo que o golpe causa (em quem usa e no alvo), lidos dos dados do próprio golpe.
  function statEffects(mv) {
    const out = { self: {}, target: {} };
    try {
      const ch = mv.chance > 0 ? mv.chance / 100 : 1;
      for (const a of mv.attrs || []) {
        if (!a || !Array.isArray(a.stats) || typeof a.stages !== "number") continue;
        const side = a.selfTarget ? out.self : out.target;
        for (const st of a.stats) side[st] = (side[st] || 0) + a.stages * ch;
      }
    } catch {}
    return out;
  }
  // Velocidade efetiva (o jogo já aplica estágios, paralisia, Tailwind) + Trick Room + prioridade do golpe
  const speedOf = p => { try { return p.getEffectiveStat(5); } catch { return p.getStat(5); } };
  const trickRoom = () => { try { return !!SCENE.arena?.getTag?.("TRICK_ROOM"); } catch { return false; } };
  const prioOf = (user, mv) => { try { return mv.getPriority ? mv.getPriority(user, true) : (mv.priority || 0); } catch { return mv?.priority || 0; } };
  const outspeeds = (a, b) => { const sa = speedOf(a), sb = speedOf(b); return trickRoom() ? sa < sb : sa > sb; };
  // a usando mvA age antes de b usando mvB? (empate de velocidade conta como não)
  const movesFirst = (a, mvA, b, mvB) => {
    const pa = mvA ? prioOf(a, mvA) : 0, pb = mvB ? prioOf(b, mvB) : 0;
    return pa !== pb ? pa > pb : outspeeds(a, b);
  };
  // Golpe mais perigoso do atacante contra o defensor; se algum derruba, prefere o que derruba com mais prioridade
  function threatMove(attacker, defender) {
    let best = null;
    for (const pm of attacker.getMoveset()) {
      const mv = pm?.getMove(); if (!mv || mv.category === 2 || moveFails(attacker, defender, mv)) continue;
      const d = (simDamage(defender, attacker, mv) || 0) * (mv.accuracy > 0 ? mv.accuracy / 100 : 1);
      const ko = d >= defender.hp, pr = prioOf(attacker, mv);
      const key = (ko ? 1e6 : 0) + (ko ? pr * 1e4 : 0) + d;
      if (!best || key > best.key) best = { mv, d, key };
    }
    return best;
  }
  // Avalia golpe considerando dano real + buffs/debuffs que ele causa.
  // Confere o golpe do turno passado: se previ muito dano e o inimigo quase não perdeu vida (Tera inesperada,
  // habilidade escondida, item, Protect...), não insiste nesse golpe contra esse inimigo nesta onda.
  // (log 13/12, onda 195: Delphox usou Thunderbolt "mata em 1" duas vezes no Talonflame e tirou só 26 de vida.)
  function checkLastHit(me, e) {
    const h = ctx.lastHit;
    const b = SCENE.currentBattle;
    if (!h || h.wv !== b?.waveIndex || h.turn === b?.turn) return;
    ctx.lastHit = null;
    if (h.me !== me.id || h.e !== e.id || !h.pred || h.mid == null) return;   // trocou alguém: não dá pra saber
    // só conta se o golpe saiu mesmo (gastou PP): dormindo, paralisado ou com flinch não é culpa do golpe
    try { const pm = me.getMoveset()[h.slot]; if (h.pp == null || !pm || pm.ppUsed <= h.pp) return; } catch { return; }
    const dealt = h.hp - e.hp;
    if (dealt < Math.min(h.pred, h.hp) * 0.25) {
      ctx.badHits = ctx.badHits || {};
      const k = `${h.wv}:${e.id}:${h.mid}`;
      // zero de dano pode ser erro de mira ou Protect: só conta depois da segunda vez
      if (dealt <= 0) { ctx.zeroHits = ctx.zeroHits || {}; ctx.zeroHits[k] = (ctx.zeroHits[k] || 0) + 1; if (ctx.zeroHits[k] < 2) return; }
      if (!ctx.badHits[k]) { ctx.badHits[k] = true; log(`${h.name} quase não fez efeito em ${e.name} (previ ~${Math.round(h.pred)}, tirou ${Math.max(0, dealt)}); não vou repetir nele.`); }
    }
  }
  function moveValue(me, e, mv) {
    if (!mv || /\(N\)\s*$/.test(mv.name || "")) return { dmg: 0, sc: 0 };
    const acc = mv.accuracy > 0 ? mv.accuracy / 100 : 1;
    let dmg = 0;
    if (mv.category !== 2) { const d = simDamage(e, me, mv); dmg = d === null ? evalMove(me, mv, [e]) : d; }
    try { if (ctx.badHits && ctx.badHits[`${SCENE.currentBattle?.waveIndex}:${e.id}:${mv.id}`]) dmg *= 0.15; } catch {}
    const t = MOVES[(mv.name || "").toLowerCase()];
    const penalty = t && mv.power > 0 ? Math.min(1, t[0] / mv.power) : 1;
    const delayed = (() => { try { return !!mv.hasAttr && mv.hasAttr("DelayedAttackAttr"); } catch { return false; } })();
    const kos = dmg >= e.hp && !delayed;
    // Moxie / Beast Boost e parecidos: derrubar dá buff, então KO vale um pouco mais
    const koBonus = kos && hasAb(me, AB.MOXIE) ? 1.1 : 1;
    let sc = (Math.min(dmg, e.hp) + (kos ? e.hp * 0.5 : 0)) * acc * penalty * fxMult(me, e, mv, dmg, kos) * koBonus;
    if (!kos && dmg > 0) {
      const fx = statEffects(mv);
      const myStat = mv.category === 0 ? 1 : 3;
      // queda no próprio atributo de ataque (Overheat, Close Combat...) pesa; aumento (Flame Charge...) ajuda
      sc *= Math.max(0.6, 1 + 0.08 * (fx.self[myStat] || 0) + 0.05 * (fx.self[5] || 0)
        - 0.05 * Math.min(0, (fx.target[2] || 0) + (fx.target[4] || 0)));
    }
    return { dmg: dmg * acc, sc };
  }
  // v0.24.9 (Leo, 24/12): o golpe mais forte do Eternatus (Eternabeam) deixa ele um turno parado recarregando.
  // Se o golpe que mais machuca tem recarga, ele só bate a cada 2 turnos: n golpes pra cair = 2n-1 turnos.
  function hasRecharge(mv) { try { return !!mv?.hasAttr && mv.hasAttr("RechargeAttr"); } catch { return false; } }
  function threatRecharges(attacker, defender) {
    let best = 0, rc = false;
    for (const pm of attacker.getMoveset()) {
      const mv = pm?.getMove(); if (!mv || mv.category === 2) continue;
      const d = simDamage(defender, attacker, mv);
      if (d !== null && d * (mv.accuracy > 0 ? mv.accuracy / 100 : 1) > best) { best = d * (mv.accuracy > 0 ? mv.accuracy / 100 : 1); rc = hasRecharge(mv); }
    }
    return rc;
  }
  const rechargeTurns = n => n >= 2 && n < 99 ? 2 * n - 1 : n;
  // v0.24.13 (log 21: Mega Golisopod "deve usar First Impression" em turnos em que esse golpe falha): a IA do jogo dá -20
  // pro golpe que vai falhar (applyConditions: First Impression/Fake Out fora do 1º turno etc.), menos Sucker Punch,
  // Upper Hand e Thunderclap. Aqui esse golpe não conta como ameaça.
  const AI_KEEP = new Set([389, 940, 949]);
  function moveFails(user, tgt, mv) {
    if (!mv || AI_KEEP.has(mv.id) || typeof mv.applyConditions !== "function") return false;
    try { return !mv.applyConditions(user, tgt, -1, true); } catch { return false; }
  }
  function threatOf(attacker, defender) {
    let best = 0;
    for (const pm of attacker.getMoveset()) {
      const mv = pm?.getMove(); if (!mv || mv.category === 2 || moveFails(attacker, defender, mv)) continue;
      const d = simDamage(defender, attacker, mv);
      if (d !== null) best = Math.max(best, d * (mv.accuracy > 0 ? mv.accuracy / 100 : 1));
    }
    return best;
  }
  // Contra um chefe só (fase 2 do chefe final): dano por turno, quantos golpes aguenta e o total que causa antes de cair
  function bossLifeValue(p, e) {
    let d = 0;
    for (const pm of p.getMoveset()) {
      const mv = pm?.getMove();
      try { if (!pm || !pm.isUsable(p, false, true)[0]) continue; } catch {}
      if (!mv || mv.category === 2 || banned(mv)) continue;
      d = Math.max(d, (simDamage(e, p, mv) || 0) * (mv.accuracy > 0 ? mv.accuracy / 100 : 1));
    }
    const t = threatOf(e, p);
    const life = t > 0 ? Math.min(6, p.hp / t) : 6;
    return { d, life, v: d * Math.max(1, life) };
  }
  // Quão bem p se sai contra e (positivo = vence com folga). freeEntry = entrou sem levar golpe.
  function matchup(p, e, entry = false) {
    let dmg = 0, prioKo = false;
    for (const pm of p.getMoveset()) {
      const mv = pm?.getMove();
      try { if (!pm || !pm.isUsable(p, false, true)[0]) continue; } catch {}
      if (!mv) continue;
      const d = moveValue(p, e, mv).dmg;
      dmg = Math.max(dmg, d);
      if (mv.category !== 2 && prioOf(p, mv) > 0 && d >= e.hp) prioKo = true;   // Quick Attack, Aqua Jet... derruba antes
    }
    const th = threatOf(e, p);
    const kill = dmg > 0 ? Math.ceil(e.hp / dmg) : 99;
    const hp = entry ? Math.max(1, p.hp - hazardDamage(p)) : p.hp;   // entrando: leva Stealth Rock/Spikes
    let die = th > 0 ? Math.ceil(hp / th) : 99;
    if (threatRecharges(e, p)) die = rechargeTurns(die);
    // quem age primeiro importa: inimigo com 1 PV mais rápido derruba um por um quem entra mais lento
    const fast = prioKo || outspeeds(p, e);
    const wins = fast ? kill <= die : kill < die;
    return Math.min(die, 20) - Math.min(kill, 20) + (fast ? 0.5 : 0) + (wins ? 2 : -1);
  }
  function preSwitchTarget(fi) {
    if (SCENE.currentBattle?.double) return -1;
    const me = SCENE.getPlayerField()[fi];
    const e = SCENE.getEnemyField().filter(x => x && !x.isFainted())[0];
    if (!me || !e) return -1;
    const cur = matchup(me, e);
    // trocar zera os buffs: com buff acumulado só troca se for MUITO melhor
    const buffed = posStages(me);
    // v0.23 (lutas fixas: rival, líderes, Elite 4, campeão, chefe final): começa com quem tem o melhor confronto,
    // mesmo que só um pouco melhor
    const key = isKeyWave(SCENE.currentBattle?.waveIndex || 0);
    let best = -1, bestM = cur + (key ? 1 : 2) + (buffed >= 2 ? 3 : 0);    // só troca se for bem melhor
    SCENE.getPlayerParty().forEach((p, i) => {
      if (i === fi || p.isFainted() || p.isOnField?.()) return;
      const m = matchup(p, e, true);
      if (m > 0 && m >= bestM) { bestM = m; best = i; }
    });
    if (best >= 0 && key) log(`Luta fixa (onda ${SCENE.currentBattle?.waveIndex}): começo com ${SCENE.getPlayerParty()[best].name}, que tem o melhor confronto contra ${e.name}.`);
    return best;
  }
  // Quanto um golpe de buff ajuda agora: ataque principal, velocidade (se ainda é mais lento), defesa do lado que o
  // inimigo ataca, e golpes que crescem com buff (Stored Power, Power Trip). Respeita o limite de +6.
  const isStackMove = mv => { try { return !!mv?.hasAttr && mv.hasAttr("PositiveStatStagePowerAttr"); } catch { return /stored power|power trip/i.test(mv?.name || ""); } };
  // Buffs continuam na próxima luta se o Pokémon ficar em campo e ela for selvagem no mesmo bioma
  // (o jogo zera em bioma novo, treinador, evento misterioso, chefe final, troca ou desmaio).
  const buffsCarry = () => { const n = (SCENE.currentBattle?.waveIndex || 0) + 1; return CONFIG.modoDeJogo !== "classico" ? n % 10 !== 1 : (n % 10 !== 1 && !isKeyWave(n) && n < 200); };
  const posStages = p => { let t = 0; for (let i = 1; i <= 5; i++) { try { t += Math.max(0, p.getStatStage(i)); } catch {} } return t; };
  function setupValue(me, e, mv, myMoves, boss) {
    const fx = statEffects(mv).self;
    const st = i => { try { return me.getStatStage(i); } catch { return 0; } };
    const carry = buffsCarry();
    const cap = boss || carry ? 6 : 4;
    const main = (() => { try { return me.getStat(1) >= me.getStat(3) ? 1 : 3; } catch { return 1; } })();
    let ePhys = true;
    try { let bp = 0, bs = 0; for (const pm of e.getMoveset()) { const m2 = pm?.getMove(); if (!m2 || m2.category === 2) continue; const d = simDamage(me, e, m2) || 0; if (m2.category === 0) bp = Math.max(bp, d); else bs = Math.max(bs, d); } ePhys = bp >= bs; } catch {}
    const g = i => (fx[i] > 0 && st(i) < cap) ? fx[i] : 0;
    let v = g(main);
    v += g(5) * (outspeeds(me, e) ? 0.2 : 0.8);                // velocidade vale muito se ainda é mais lento
    v += g(ePhys ? 2 : 4) * 0.6 + g(ePhys ? 4 : 2) * 0.15;      // defesa do lado que o inimigo bate
    if (myMoves.some(isStackMove)) v += Object.values(fx).reduce((a, x) => a + Math.max(0, x), 0) * 0.5;
    if (carry && !(e.isBoss?.())) v *= 1.3;                      // o buff ainda vai servir nas próximas ondas
    if (eternaPhase(e) === 1) v *= 1.5;                          // Eternatus: buff da fase 1 continua na fase 2
    return v;
  }

  const physicalAttacker = (atk, def) => {
    try { let bp = 0, bs = 0; for (const pm of atk.getMoveset()) { const m2 = pm?.getMove(); if (!m2 || m2.category === 2) continue; const d = simDamage(def, atk, m2) || 0; if (m2.category === 0) bp = Math.max(bp, d); else bs = Math.max(bs, d); } return bp >= bs; } catch { return true; }
  };
  // Dano que p leva ao entrar: Intimidate baixa o ataque físico do inimigo em 1 estágio (~2/3 do dano)
  const entryThreat = (e, p) => { const th = threatOf(e, p); return hasAb(p, AB.INTIMIDATE) && physicalAttacker(e, p) ? th * 0.67 : th; };

  // ---------------- PP Up / PP Max ----------------
  // Melhor golpe pra ganhar PP: golpe forte de pouco PP (Hydro Pump, Fire Blast, Close Combat...) do Pokémon mais forte
  function ppUpTarget(party) {
    let best = null;
    for (const p of party) {
      if (!p || p.isFainted()) continue;
      const pw = (p.level || 1) * 1000 + statSum(p);
      p.getMoveset().forEach((pm, slot) => {
        const mv = pm?.getMove();
        if (!mv || mv.category === 2 || (mv.power || 0) < 60 || banned(mv)) return;
        let max = 0, ups = 0; try { max = pm.getMovePp(); ups = pm.ppUp || 0; } catch {}
        if (max <= 0 || ups >= 3) return;
        const v = pw * (mv.power / 100) * (16 / Math.max(5, max));   // menos PP = mais precisa
        if (!best || v > best.v) best = { p, slot, v, max, name: mv.name };
      });
    }
    return best && best.max <= 16 ? best : null;
  }

  // ---------------- natureza (Mints) ----------------
  // Natureza n: sobe NAT_ORDER[floor(n/5)], desce NAT_ORDER[n%5] (iguais = neutra). Índices de atributo: 1 Atq, 2 Def, 3 AtqEsp, 4 DefEsp, 5 Vel.
  const NAT_ORDER = [1, 2, 5, 3, 4];
  function natureWeights(p) {
    const b = baseOf(p); // [PV, Atq, Def, AtqEsp, DefEsp, Vel]
    let phys = 0, spec = 0;
    try { for (const pm of p.getMoveset()) { const mv = pm?.getMove(); if (!mv || mv.category === 2) continue; if (mv.category === 0) phys += mv.power || 60; else spec += mv.power || 60; } } catch {}
    const main = (b[1] || 0) >= (b[3] || 0) ? 1 : 3, other = main === 1 ? 3 : 1;
    const usesOther = (main === 1 ? spec : phys) > 0.4 * Math.max(1, main === 1 ? phys : spec);
    const w = { 1: 0, 2: 0.3, 3: 0, 4: 0.3, 5: (b[5] || 0) >= 80 ? 0.8 : 0.25 };
    w[main] = 1; w[other] = usesOther ? 0.6 : 0;
    return w;
  }
  function natureScore(p, n) {
    const inc = NAT_ORDER[Math.floor(n / 5)], dec = NAT_ORDER[n % 5];
    if (inc === dec) return 0;
    const w = natureWeights(p);
    return w[inc] - w[dec];
  }
  const natureOf = p => { try { return p.getNature(); } catch { return p.nature ?? 0; } };
  // Melhor Pokémon pra receber essa Mint (ganho x força); null se ninguém melhora
  function mintTarget(n, party) {
    let best = null;
    for (const p of party) {
      if (!p || p.isFainted()) continue;
      const gain = natureScore(p, n) - natureScore(p, natureOf(p));
      if (gain < 0.5) continue;
      const v = gain * ((p.level || 1) * 1000 + statSum(p));
      if (!best || v > best.v) best = { p, gain, v };
    }
    return best;
  }

  // ---------------- Terastalização do seu lado ----------------
  // Só 1 Tera por bioma: guarda pra chefe/luta importante, a não ser que vire a luta (derrubar agora ou sobreviver).
  function teraPlan(me, e, usable, base) {
    if (!CONFIG.usarTera) return null;
    let canT = false;
    try { const h = SCENE.ui.getHandler(); canT = typeof h?.canTera === "function" && h.canTera(); } catch {}
    if (!canT || me.isTerastallized) return null;
    let best = null, thr = 0;
    me.isTerastallized = true;
    try {
      for (const x of usable) { const v = moveValue(me, e, x.mv); if (!best || v.sc > best.sc) best = { ...v, i: x.i, mv: x.mv }; }
      thr = threatOf(e, me);
    } finally { me.isTerastallized = false; }
    if (!best) return null;
    const tKill = best.dmg > 0 ? Math.ceil(e.hp / best.dmg) : 99, tDie = thr > 0 ? Math.ceil(me.hp / thr) : 99;
    const wv = SCENE.currentBattle?.waveIndex || 0;
    const important = !!e.isBoss?.() || isKeyWave(wv) || !!SCENE.currentBattle?.trainer?.config?.isBoss;
    const turns = (k, d) => (d > k ? 1 : 0);                      // 1 = vence a troca de golpes
    const gainKill = base.tKill > 1 && tKill === 1;
    const gainLive = base.tDie <= 1 && tDie >= 2;
    const dmgGain = best.dmg / Math.max(1, base.dmg);
    if (gainLive || (gainKill && important) || (important && (dmgGain >= 1.3 || tDie >= base.tDie + 1) && turns(tKill, tDie) >= turns(base.tKill, base.tDie)))
      return { slot: best.i, why: `Terastalizando ${me.name} (tipo ${me.getTeraType()}): ${gainLive ? "sobrevive" : gainKill ? "derruba agora" : "mais dano/defesa"} contra ${e.name}.` };
    return null;
  }

  // ---------------- prever o treinador (mesma regra do jogo) ----------------
  // O jogo troca o Pokémon do treinador quando um reserva tem "matchup" 3x melhor (2x pra líderes/rivais/chefes)
  // que o atual contra o seu Pokémon em campo. A troca acontece antes do seu golpe, então o golpe acerta quem entra.
  function predictSwitch(e) {
    try {
      const b = SCENE.currentBattle, tr = b?.trainer;
      if (!tr || !e || typeof tr.getPartyMemberMatchupScores !== "function") return null;
      if (e.getMoveQueue && e.getMoveQueue().length) return null;
      if (e.isTrapped && e.isTrapped()) return null;
      const scores = tr.getPartyMemberMatchupScores(e.trainerSlot, true);
      if (!scores || !scores.length) return null;
      const opps = e.getOpponents ? e.getOpponents() : SCENE.getPlayerField().filter(p => p && !p.isFainted());
      if (!opps.length) return null;
      const cur = opps.map(o => e.getMatchupScore(o)).reduce((a, x) => a + x, 0) / opps.length;
      const sorted = tr.getSortedPartyMemberMatchupScores(scores);
      const cnt = b.enemySwitchCounter || 0;
      const mult = 1 - (cnt ? Math.pow(0.1, 1 / cnt) : 0);
      if (sorted[0][1] * mult >= cur * (tr.config?.isBoss ? 2 : 3)) return SCENE.getEnemyParty()[sorted[0][0]] || null;
    } catch (err) { console.warn(err); }
    return null;
  }
  // O treinador vai terastalizar esse Pokémon agora? Se sim, calcula como se já tivesse (o tipo muda antes dos golpes).
  function willTera(p) {
    try { const tr = SCENE.currentBattle?.trainer; return !!(tr && tr.shouldTera && !p.isTerastallized && tr.shouldTera(p)); } catch { return false; }
  }
  function withTera(p, fn) {
    if (!p || !willTera(p)) return fn();
    p.isTerastallized = true;
    try { return fn(); } finally { p.isTerastallized = false; }
  }
  // Golpe de cura (Roost, Recover, Synthesis, Slack Off, Moonlight...): vale quando cura mais do que apanha
  function healPick(me, usable, eDmg, faster, tKill) {
    const max = (() => { try { return me.getMaxHp(); } catch { return 1; } })();
    const r = me.hp / max;
    const wv = SCENE.currentBattle?.waveIndex || 0;
    if (ctx.healWave !== wv) { ctx.healWave = wv; ctx.heals = 0; }
    if (ctx.heals >= 3 || r >= 0.5) return null;
    if (faster && tKill <= 1) return null;                      // dá pra derrubar antes: ataca
    if (!faster && eDmg >= me.hp) return null;                  // morre antes de curar
    for (const x of usable) {
      const mv = x.mv;
      if (!mv || mv.category !== 2 || !mv.hasAttr) continue;
      let heal = false, rest = false;
      try { heal = mv.hasAttr("HealAttr") && !mv.hasAttr("HealOnAllyAttr"); rest = mv.hasAttr("RestAttr"); } catch {}
      if (!heal) continue;
      if (rest ? (r > 0.35 || eDmg > max * 0.3) : eDmg > max * 0.45) continue; // cura precisa superar o dano
      ctx.heals++;
      return x;
    }
    return null;
  }

  // v0.22.2 (Leo, 14/12): o PokéRogue usa sorteio fixo por onda: repetindo as mesmas ações, sai tudo igual (dano,
  // crítico, jogada do inimigo). Então na nova tentativa o bot muda uma decisão: no turno em que caiu o primeiro
  // Pokémon (e a cada tentativa um turno antes), usa a 2ª melhor opção em vez da mesma.
  function battlePlan() {
    const plan = battlePlanCore();
    try { return searchPick("cmd0", plan, () => commandAlts(0)); } catch (err) { console.warn(err); }
    return plan;
  }

  // ---------------- v0.25: busca nas novas tentativas ----------------
  // O PokéRogue usa sorteio fixo por onda: as mesmas jogadas dão o mesmo resultado. Então cada tentativa anota as decisões
  // (golpe, alvo, troca, quem entra) e quanto do time inimigo caiu. A próxima refaz a melhor tentativa até um ponto,
  // muda uma decisão ali e segue jogando normal. Cada tentativa parte da melhor até agora, em vez de começar do zero.
  const srch = () => {
    const wv = SCENE.currentBattle?.waveIndex || 0;
    if (!ctx.sr || ctx.sr.w !== wv) {
      const o = load("sr", null);                                     // a página foi recarregada no meio da busca desta onda
      if (o && o.w === wv && o.run === S.runs) { ctx.sr = o; return o; }
      ctx.sr = { w: wv, n: 0, acts: [], pool: [], tried: {}, cut: -1, base: null, last: null, best: 0, bestN: 0, run: S.runs, wins: 0, final: false };
    }
    return ctx.sr;
  };
  const actKey = a => !a ? "-" : a.type === "switch" ? `s${a.target}` : a.type === "pre" ? `p${a.target}` : a.type === "tera" ? `t${a.slot}` : `m${a.slot}:${a.target ?? -1}`;
  // Quanto da luta foi vencido: vida tirada do time inimigo (fase 2 do chefe final vale mais) + um pouco da nossa vida
  function searchScore() {
    let mx = 0, hp = 0, p2 = 0;
    for (const e of SCENE.getEnemyParty()) { if (!e) continue; mx += e.getMaxHp(); hp += Math.max(0, e.hp); if (eternaPhase(e) === 2) p2 = 1; }
    let my = 0, mm = 0; for (const p of SCENE.getPlayerParty()) { my += Math.max(0, p.hp); mm += p.getMaxHp(); }
    return p2 + (mx ? 1 - hp / mx : 0) + (mm ? my / mm : 0) * 0.05;
  }
  // Quem está na frente: fração da nossa vida menos a do inimigo (time inteiro)
  function searchBal() {
    const f = L => { let h = 0, m = 0; for (const p of L) if (p) { h += Math.max(0, p.hp); m += p.getMaxHp(); } return m ? h / m : 0; };
    return f(SCENE.getPlayerParty()) - f(SCENE.getEnemyParty());
  }
  const maxResets = wv => wv > CONFIG.ondaResetsTarde ? CONFIG.maxResetsTarde : CONFIG.maxResetsPorLuta;
  function searchMaxTries(wv) {
    let fb = false; try { fb = !!SCENE.gameMode?.isBattleClassicFinalBoss?.(wv); } catch {}
    const n = fb ? Math.round((CONFIG.tentativasChefeFinal || 0) * 2.5)
      : wv >= 100 ? Math.round(CONFIG.tentativasPorOnda * 2.5) : Math.min(CONFIG.tentativasPorOnda, wv >= 40 ? 25 : 8);
    return Math.min(n, maxResets(wv));
  }
  // v0.25.4: quantas vezes esta luta já recomeçou, por derrota ou por vitória cara (S.retry cobre a busca que não foi salva)
  const resetsUsed = wv => Math.max(srch().n, S.retry && S.retry.w === wv ? S.retry.n : 0);
  // Depois de vencer uma vez, os 2 últimos recomeços ficam guardados pra repetir a melhor vitória (o 2º é pra se a repetição sair diferente)
  const canExplore = wv => resetsUsed(wv) < maxResets(wv) - 2;
  // Guarda a busca fora da memória (só os campos simples das jogadas), pra continuar depois de recarregar a página
  function searchSave() {
    const R = srch();
    const simple = a => { if (!a || typeof a !== "object") return a ?? null; const o = {}; for (const [k, v] of Object.entries(a)) if (v === null || ["string", "number", "boolean"].includes(typeof v)) o[k] = v; return o; };
    const L = acts => acts && acts.map(x => ({ ...x, a: simple(x.a) }));
    try { save("sr", { ...R, last: null, acts: L(R.acts), base: L(R.base), pool: R.pool.map(x => ({ sc: x.sc, acts: L(x.acts) })) }); } catch (e) { console.warn(e); }
  }
  // Próxima tentativa = refazer igual à melhor (já escolhida), sem mudar nada
  function searchFinal() {
    const R = srch();
    R.n++; R.acts = []; R.last = null; R.div = false; R.base = R.pool[0].acts; R.cut = 1e9; R.final = true;
  }
  // Estado do time depois de vencer, de 0 a 1: quem está de pé (e com quanta vida), pesando os mais fortes
  function winQuality() {
    let a = 0, t = 0;
    for (const p of SCENE.getPlayerParty()) { const w = statSum(p); t += w; if (!p.isFainted()) a += w * (0.6 + 0.4 * p.hp / p.getMaxHp()); }
    return t ? a / t : 1;
  }
  // v0.25: vitória cara. Vencer com 4 desmaiados e sem dinheiro só empurra a derrota pra luta seguinte. A run salva é a do
  // começo da onda (como no "Salvar e sair"), então recarregar antes de pegar a recompensa refaz a luta. Refaz algumas
  // vezes procurando uma vitória melhor e no fim repete a melhor que achou.
  // no fim da run (Elite 4, campeão, rival) as lutas vêm coladas: vale insistir o dobro
  const winTries = w => Math.ceil((CONFIG.refazerVitoriaCara || 0) * (w >= 160 ? 2 : w >= 100 ? 1 : 0.5));
  function costlyWin(wave) {
    if (!CONFIG.refazerVitoriaCara || CONFIG.modoDeJogo !== "classico" || wave < 20 || wave >= 200 || freeHealNext(wave)) return false;
    if (SCENE.currentBattle?.isBattleMysteryEncounter?.()) return false;
    const R = srch();
    if (!R.acts.length || R.acts.some(a => a.k === "ball") || R.final) return false;
    const party = SCENE.getPlayerParty(), ws = ctx.waveStart && ctx.waveStart.w === wave ? ctx.waveStart : null;
    const down = party.filter(p => p.isFainted()).length, lost = down - (ws ? ws.down : 0);
    // 1 desmaiado que dá pra pagar o Revive não justifica refazer; 2 ou mais, só se sobrar bastante dinheiro
    const rc = Math.max(1, shopReviveCost()), money = SCENE.money || 0, canPay = money >= rc * 6 ? 2 : money >= rc * 1.3 ? 1 : 0;
    const q = winQuality(), sc = 2 + q, max = Math.min(winTries(wave), maxResets(wave) - 2);
    // da onda 140 em diante, sair vivo mas com pouca vida e sem dinheiro pra curar também conta como vitória cara
    const worn = wave >= 140 && ws && q < 0.72 && ws.hp - party.reduce((a, p) => a + p.hp, 0) / Math.max(1, party.reduce((a, p) => a + p.getMaxHp(), 0)) > 0.2 && money < rc * 3;
    if (lost <= canPay && !worn && !R.wins) return false;
    const best = R.pool.length ? R.pool[0].sc : 0;
    if ((lost > canPay || worn) && R.wins < max && canExplore(wave)) {
      R.wins++;
      const n = R.wins;
      searchNext(sc); searchSave();
      log(`Venci a onda ${wave}, mas saiu caro: perdi ${lost} Pokémon (${down} desmaiados, ₽${SCENE.money || 0}). Refazendo a luta pra vencer melhor (${n}/${max}). Time com ${Math.round(q * 100)}%, melhor até agora ${Math.round((R.pool[0].sc - 2) * 100)}%.`);
      return true;
    }
    if (best > sc + 0.03 && resetsUsed(wave) < maxResets(wave)) { searchFinal(); searchSave(); log(`Onda ${wave}: repetindo a melhor vitória que achei (time com ${Math.round((best - 2) * 100)}%).`); return true; }
    if (R.wins) log(`Onda ${wave}: fico com esta vitória (time com ${Math.round(q * 100)}%).`);
    return false;
  }
  // O time caiu: prepara a próxima tentativa e devolve true, ou devolve false pra encerrar a run
  function retryAfterLoss(wv) {
    const maxTry = searchMaxTries(wv), R = srch(), used = resetsUsed(wv);
    const hasWin = () => R.pool.length > 0 && R.pool[0].sc >= 2;     // já venceu esta onda antes: no fim repete a vitória
    if (used < maxResets(wv) && hasWin()) {
      if (R.final && !canExplore(wv)) { R.final = false; R.pool.shift(); }   // a repetição saiu diferente e perdeu: tenta a vitória seguinte
      if (hasWin() && !R.final && (!canExplore(wv) || ++R.wins > winTries(wv))) {
        S.retry.n = used + 1; persist();
        searchFinal(); searchSave();
        log(`Onda ${wv}: perdi refazendo a luta; repetindo a melhor vitória que achei (${used + 1}/${maxResets(wv)}).`);
        return true;
      }
    }
    const won = hasWin();
    const stale = !won && R.n - R.bestN >= (wv >= 100 ? 25 : 12) && R.best < 0.5 && (wv < 100 || (R.rs || 0) >= 2);   // muito tempo sem avançar e longe de vencer
    if (used < maxResets(wv) && ((used < maxTry && !stale) || won)) {
      S.retry.n = used + 1; persist();
      const sc = searchNext(); searchSave();
      log(`Time caiu na onda ${wv}; tentando a luta de novo (${used + 1}/${won ? maxResets(wv) : maxTry}). Venci ${Math.round(sc * 100)}% desta luta, melhor até agora ${won ? "já venci" : Math.round(R.best * 100) + "%"}.`);
      return true;
    }
    log(`Onda ${wv}: já tentei ${used} vezes; encerrando a run.`);
    return false;
  }
  // Terminou uma tentativa: guarda e escolhe de onde a próxima parte
  function searchNext(won) {
    const R = srch();
    const sc = won || searchScore();
    if (R.final) { R.final = false; R.pool.shift(); }                 // a repetição saiu diferente e perdeu: descarta
    if (R.acts.length) R.pool.push({ sc, acts: R.acts });
    if (sc > R.best + 0.01) { R.best = sc; R.bestN = R.n; }
    R.pool.sort((a, b) => b.sc - a.sc); R.pool = R.pool.slice(0, 5);
    // v0.25.2: 30 tentativas sem melhorar = a busca empacou nessa linha de jogo. Recomeça do zero, sem as tentativas
    // antigas (no laboratório, recomeçar venceu 3 de 8 lutas que já tinham sido perdidas em 60 tentativas)
    if (!won && R.pool.length && R.pool[0].sc < 2 && R.n - Math.max(R.bestN, R.from || 0) >= 30) {
      R.rs = (R.rs || 0) + 1; R.from = R.n + 1; R.bestN = R.n + 1; R.best = 0; R.pool = []; R.tried = {};
      log(`Onda ${R.w}: 30 tentativas sem melhorar; recomeçando a busca por outro caminho.`);
    }
    R.n++; R.div = false; R.acts = []; R.last = null; R.cut = -1; R.base = null;
    if (R.pool.length) {
      const P = R.pool[0].sc >= 2 ? R.pool.filter(x => x.sc >= 2) : R.pool;   // já venceu: parte só das vitórias
      const b = P[Math.random() < 0.6 ? 0 : Math.floor(Math.random() * P.length)];
      let lim = b.acts.findIndex(a => a.k === "ball"); if (lim < 0) lim = b.acts.length;
      R.base = b.acts;
      // onde mexer: perto dos momentos em que a luta piorou (nossa vida caiu mais que a do inimigo), que é onde houve erro
      const W = []; let tot = 0;
      for (let i = 0; i < lim; i++) {
        const nx = b.acts[Math.min(b.acts.length - 1, i + 1)]?.bal ?? -1, n2 = i + 2 < b.acts.length ? b.acts[i + 2].bal : -1;
        const w = 0.06 + Math.max(0, (b.acts[i].bal ?? 0) - Math.min(nx, n2)); W.push(w); tot += w;
      }
      let r = Math.random() * tot; R.cut = Math.max(0, lim - 1);
      if (Math.random() < 0.4) R.cut = Math.floor((1 - Math.random() * 0.35) * Math.max(1, lim) * 0.9999);   // ou no terço final
      else for (let i = 0; i < W.length; i++) { r -= W[i]; if (r <= 0) { R.cut = i; break; } }
    }
    return sc;
  }
  // kind = tipo da decisão; plan = o que o bot faria; alts() = [{a, v}] opções possíveis com peso
  function searchPick(kind, plan, alts) {
    const R = srch(), b = SCENE.currentBattle, f = SCENE.getPlayerField().map(p => p?.id).join(",");
    const same = `${kind}:${b?.turn}:${f}:${SCENE.getEnemyField().map(p => p?.id).join(",")}`;
    if (R.last && R.last.same === same && kind.startsWith("cmd")) {   // a mesma tela voltou (golpe recusado etc.)
      if (++R.last.rep <= 1) return R.last.a;
      return plan;
    }
    const i = R.acts.length;
    const st = SCENE.getPlayerField().concat(SCENE.getEnemyField()).map(p => `${p?.species?.speciesId}/${p?.hp}`).join(" ");
    let a = plan;
    if (R.n > 0) {
      const b0 = R.base && R.base[i];
      if (b0 && i <= R.cut && b0.st !== st && !R.div) { R.div = true; log(`  (tentativa ${R.n}: a luta saiu diferente na jogada ${i}: ${b0.st} x ${st})`); }
      if (b0 && i < R.cut && b0.k === kind) a = b0.a;
      else if (R.final) { /* repetição da melhor: segue o plano normal onde não casa */ }
      else if (i === R.cut || (i > R.cut && Math.random() < 0.12)) {
        const pre = R.acts.map(x => actKey(x.a)).join("|");
        const T = R.tried[pre] = R.tried[pre] || [];
        if (plan && !T.includes(actKey(plan))) T.push(actKey(plan));
        if (b0 && i === R.cut && !T.includes(actKey(b0.a))) T.push(actKey(b0.a));
        const L = (alts() || []).filter(o => o.v > 0 && !T.includes(actKey(o.a)));
        let r = Math.random() * L.reduce((q, o) => q + o.v, 0), pick = null;
        for (const o of L) { r -= o.v; if (r <= 0) { pick = o.a; break; } }
        if (pick) { a = pick; T.push(actKey(pick)); if (i === R.cut) log(`Tentativa ${R.n}: refiz ${i} jogada(s) e mudei: ${pick.name || actKey(pick)}.`); }
      } else if (i < R.cut) R.cut = i;                                 // a luta saiu diferente: muda a partir daqui
    }
    R.acts.push({ k: kind, a, st, bal: searchBal() });
    R.last = { same, a, rep: 0 };
    return a;
  }
  // Todas as jogadas possíveis de quem está em campo, com um peso pelo quanto parecem boas
  function commandAlts(fi) {
    const me = SCENE.getPlayerField()[fi], dbl = !!SCENE.currentBattle?.double;
    const en = SCENE.getEnemyField().filter(x => x && !x.isFainted());
    if (!me || !en.length) return [];
    const out = [];
    let top = 1;
    me.getMoveset().forEach((pm, i) => {
      const mv = pm?.getMove(); if (!mv || banned(mv)) return;
      try { if (!pm.isUsable(me, false, true)[0]) return; } catch {}
      if (mv.category === 2) { out.push({ a: { type: "move", slot: i, target: dbl ? en[0].getBattlerIndex() : -1, name: mv.name }, v: moveFails(me, en[0], mv) ? 0 : 0.35 }); return; }
      const ally = dbl ? SCENE.getPlayerField()[1 - fi] : null;
      if (ally && !ally.isFainted() && SPREAD_ALL.includes(mv.moveTarget) && (simDamage(ally, me, mv) || 0) * 0.75 >= ally.hp) return;
      for (const e of en) { const sc = moveValue(me, e, mv).sc / Math.max(1, e.getMaxHp()); if (sc > 0) { out.push({ a: { type: "move", slot: i, target: dbl ? e.getBattlerIndex() : -1, name: mv.name }, d: sc }); top = Math.max(top, 0); } }
    });
    const best = Math.max(0.0001, ...out.map(o => o.d || 0));
    for (const o of out) if (o.d) o.v = 0.05 + o.d / best;
    let trapped = false; try { trapped = !!me.isTrapped?.(); } catch {}
    const nf = dbl ? 2 : 1;
    if (!trapped) SCENE.getPlayerParty().forEach((p, i) => {
      if (i < nf || p.isFainted() || (dbl && ctx.planned?.swTo === i)) return;
      const m = Math.max(...en.map(e => { try { return matchup(p, e, true); } catch { return -5; } }));
      out.push({ a: { type: "switch", target: i, name: `troca por ${p.name}`, why: `Busca: trocando por ${p.name}.` }, v: Math.max(0.08, 0.4 + 0.08 * Math.max(-4, Math.min(6, m))) });
    });
    if (!dbl && CONFIG.usarTera) {
      try { const h = SCENE.ui.getHandler(); if (h.canTera && h.canTera() && !me.isTerastallized) { const o = out.filter(x => x.d).sort((x, y) => y.d - x.d)[0]; if (o) out.push({ a: { type: "tera", slot: o.a.slot, why: `Terastalizando ${me.name}.`, name: "Tera" }, v: 0.5 }); } } catch {}
    }
    return out;
  }
  const benchAlts = (list, type) => {
    const en = SCENE.getEnemyField().filter(x => x && !x.isFainted());
    return list.map(i => { const p = SCENE.getPlayerParty()[i]; const m = en.length ? Math.max(...en.map(e => { try { return matchup(p, e, true); } catch { return -5; } })) : 0; return { a: { type, target: i, name: p.name }, v: Math.max(0.15, 0.6 + 0.08 * Math.max(-5, Math.min(6, m))) }; });
  };
  // ---------------- v0.22.4: golpes de dois turnos que escondem o inimigo ----------------
  // Log 14/12 (onda 115, Lysandre): Gyarados usou Bounce e o bot atacou 3 vezes no vazio (Fezandipiti e Cloyster
  // agiam antes dele, com ele no ar). No jogo, golpe contra alvo escondido erra, menos os que têm HitsTagAttr
  // daquele esconderijo (Thunder/Hurricane/Smack Down no ar, Earthquake debaixo da terra, Surf debaixo d'água).
  const SEMI_TAGS = ["FLYING", "UNDERGROUND", "UNDERWATER", "HIDDEN"];
  const semiTag = p => { try { for (const t of SEMI_TAGS) if (p.getTag && p.getTag(t)) return t; } catch {} return null; };
  const hitsHidden = (mv, tag) => { try { return mv.getAttrs("HitsTagAttr").some(a => a.tagType === tag); } catch { return false; } };
  const hidesUser = mv => { try { return !!(mv.isChargingMove && mv.isChargingMove() && mv.hasChargeAttr("SemiInvulnerableAttr")); } catch { return false; } };
  function semiPlan(me, e, usable, o) {
    const tag = semiTag(e);
    let landMv = null;                                          // o golpe que vai cair no próximo turno
    if (tag) {
      try { const q = e.getMoveQueue?.()[0]; const id = q && (q.move ?? q); landMv = e.getMoveset().map(pm => pm?.getMove()).find(m => m && m.id === id) || null; } catch {}
    }
    // caso A: já está escondido e eu ajo antes dele descer -> só acerta golpe próprio pro esconderijo
    // caso B: ele vai se esconder agora e eu sou mais lento -> meu ataque deste turno erra
    const caseA = tag && o.faster;
    const caseB = !tag && !o.faster && o.et?.top && o.et.top.p >= 0.8 && hidesUser(o.et.top.mv);
    if (!caseA && !caseB) return null;
    const turn = SCENE.currentBattle?.turn || 0;
    const wv = SCENE.currentBattle?.waveIndex || 0;
    const say = msg => { if (ctx.semiLogged !== `${wv}:${turn}`) { ctx.semiLogged = `${wv}:${turn}`; log(msg); } };
    if (caseA) {
      let hit = null;
      for (const x of usable) {
        if (!x.mv || x.mv.category === 2 || !hitsHidden(x.mv, tag)) continue;
        const v = moveValue(me, e, x.mv);
        if (v.dmg > 0 && (!hit || v.dmg > hit.dmg)) hit = { i: x.i, dmg: v.dmg, mv: x.mv };
      }
      if (hit) { say(`${e.name} está escondido (${tag}); ${hit.mv.name} acerta mesmo assim.`); return { type: "move", slot: hit.i }; }
      // Protect: ele desce em cima da proteção
      const pr = usable.find(x => PROTECT_IDS.has(x.mv?.id));
      if (pr && ctx.protTurnS !== `${wv}:${turn - 1}`) {
        ctx.protTurnS = `${wv}:${turn}`;
        say(`${e.name} está escondido (${tag}); ${me.name} usa ${pr.mv.name} e ele desce na proteção.`);
        return { type: "move", slot: pr.i };
      }
    }
    // buff em mim mesmo: o turno é de graça (o inimigo não pode ser atingido)
    let bestSet = null;
    const myMoves = me.getMoveset().map(pm => pm?.getMove()).filter(Boolean);
    for (const x of usable) {
      if (x.mv?.category !== 2) continue;
      let v = 0; try { v = setupValue(me, e, x.mv, myMoves, !!e.isBoss?.()); } catch {}
      if (v >= 1 && (!bestSet || v > bestSet.v)) bestSet = { ...x, v };
    }
    // quanto o golpe que vai cair tira de mim
    const land = landMv || (caseB ? o.et.top.mv : null);
    const dmgTo = p => { if (!land) return 0; const d = simDamage(p, e, land, 1); return d == null ? 0 : d; };
    const myDie = dmgTo(me) >= me.hp;
    if (bestSet && !myDie) { say(`${e.name} vai ficar escondido neste turno; ${me.name} aproveita pra usar ${bestSet.mv.name}.`); return { type: "move", slot: bestSet.i }; }
    // vou cair quando ele descer: troca por quem aguenta bem o golpe (a troca é antes, ele desce no reserva)
    if (myDie && land && ctx.semiSw !== wv) {
      let cand = null;
      SCENE.getPlayerParty().forEach((p, i) => {
        if (i === 0 || p.isFainted()) return;
        const left = p.hp - hazardDamage(p) - dmgTo(p);
        if (left < p.getMaxHp() * 0.4) return;
        if (!cand || left / p.getMaxHp() > cand.f) cand = { i, f: left / p.getMaxHp(), name: p.name };
      });
      if (cand) { ctx.semiSw = wv; say(`${e.name} vai descer com ${land.name} e derrubar ${me.name}; trocando por ${cand.name}, que aguenta.`); return { type: "switch", target: cand.i }; }
    }
    if (bestSet) { say(`${e.name} vai ficar escondido; ${me.name} usa ${bestSet.mv.name}.`); return { type: "move", slot: bestSet.i }; }
    return null;                                                // sem opção melhor: ataca normal
  }

  // ---------------- v0.26: plano da luta inteira (time contra time) ----------------
  // No laboratório, mudar uma jogada pra uma troca virou lutas perdidas 2x mais que mudar o golpe: o bot trocava pouco e
  // olhava só o confronto do momento. Aqui a luta é simulada até o fim, com o dano de todos contra todos, e cada opção
  // (ficar ou trocar por cada reserva) recebe a nota do melhor final que alcança: 1 + estado do time se vence,
  // ou a parte da luta vencida se perde. Só ataque e troca; buffs e status ficam com as regras de battlePlanCore.
  function teamMatrix(P, Q) {
    const stg = (p, mv) => { try { const s = p.getStatStage(mv.category === 0 ? 1 : 3); return s >= 0 ? 2 / (2 + s) : (2 - s) / 2; } catch { return 1; } };
    const off = p => !(p.isOnField && p.isOnField());
    const D = P.map(p => Q.map(e => {
      let d = 0, m = null;
      for (const pm of p.getMoveset()) {
        const mv = pm?.getMove(); if (!mv || mv.category === 2 || banned(mv)) continue;
        try { if (!pm.isUsable(p, false, true)[0]) continue; } catch {}
        const x = moveValue(p, e, mv).dmg * (mv.accuracy > 0 ? mv.accuracy / 100 : 1);
        if (x > d) { d = x; m = mv; }
      }
      return { d, back: m && !off(p) ? stg(p, m) : 1, pr: m ? prioOf(p, m) : 0 };   // back: dano se sair e voltar (os estágios zeram)
    }));
    const E = Q.map(e => P.map(p => {
      const dist = enemyMoveDist(e, p); let exp = 0, max = 0;
      for (const c of dist) { const d = c.d * (c.mv.accuracy > 0 ? c.mv.accuracy / 100 : 1); exp += c.p * d; max = Math.max(max, d); }
      const top = dist.slice().sort((a, b) => b.p - a.p)[0];
      return { d: dist.length ? 0.6 * exp + 0.4 * max : threatOf(e, p), dist, pr: top?.mv ? prioOf(e, top.mv) : 0 };
    }));
    // golpe escolhido contra quem estava em campo (a), acertando quem entra (k). Usa todos os golpes prováveis: contar só o
    // mais provável fazia a troca parecer de graça quando ele era Roost ou outro golpe de status
    const memo = {};
    const entry = (j, a, k) => memo[`${j}:${a}:${k}`] ??= (() => {
      let exp = 0, max = 0;
      for (const c of E[j][a].dist) { if (c.p < 0.05 || c.mv.category === 2) continue; const d = (simDamage(P[k], Q[j], c.mv) || 0) * (c.mv.accuracy > 0 ? c.mv.accuracy / 100 : 1); exp += c.p * d; max = Math.max(max, d); }
      return 0.6 * exp + 0.4 * max;
    })();
    return { D, E, entry, fast: P.map(p => Q.map(e => outspeeds(p, e))), hz: P.map(p => hazardDamage(p)) };
  }
  // me = quem está em campo (-1: vaga aberta, alguém vai entrar de graça). Devolve a nota de cada opção: "stay" ou o índice no time.
  function teamPlan(meIdx) {
    const party = SCENE.getPlayerParty(), e0 = SCENE.getEnemyField().find(x => x && !x.isFainted());
    const Pi = party.map((p, i) => i).filter(i => party[i] && (i === meIdx || !party[i].isFainted()));
    const P = Pi.map(i => party[i]), Q = SCENE.getEnemyParty().filter(x => x && !x.isFainted());
    const j0 = Q.indexOf(e0), a0 = Pi.indexOf(meIdx);
    if (j0 < 0 || !P.length) return null;
    const M = withTera(e0, () => teamMatrix(P, Q));
    const wP = P.map(p => statSum(p)), W = party.reduce((s, p) => s + statSum(p), 0), mP = P.map(p => p.getMaxHp()), mQ = Q.map(q => q.getMaxHp()), HQ = SCENE.getEnemyParty().reduce((s, q) => s + (q ? q.getMaxHp() : 0), 0);
    const nota = s => {
      const left = s.q.reduce((x, h) => x + Math.max(0, h), 0);
      const nosso = s.p.reduce((x, h, i) => x + (h > 0 ? wP[i] * (0.6 + 0.4 * h / mP[i]) : 0), 0) / W;
      return left <= 0 ? 1 + nosso : 1 - left / HQ - (nosso > 0 ? 0 : 0.2);
    };
    const guia = s => nosso(s) - s.q.reduce((x, h, j) => x + (h > 0 ? 0.6 + 0.4 * h / mQ[j] : 0), 0) / Q.length;
    const nosso = s => s.p.reduce((x, h, i) => x + (h > 0 ? 0.6 + 0.4 * h / mP[i] : 0), 0) / P.length;
    const nextEnemy = s => {                                        // quem o treinador manda: melhor confronto contra quem está em campo
      let b = -1, bv = -1e9;
      s.q.forEach((h, j) => { if (h <= 0) return; const v = M.E[j][s.a].d / mP[s.a] - M.D[s.a][j].d / h; if (v > bv) { bv = v; b = j; } });
      return b;
    };
    const dmgOf = (s, a, j) => M.D[a][j].d * (s.out & (1 << a) ? M.D[a][j].back : 1);
    const enter = (s, k) => { const p = s.p.slice(); p[k] -= M.hz[k]; return { ...s, p, a: k }; };
    const sw = (s, k) => { const n = enter(s, k); n.out = s.out | (1 << s.a); n.p[k] -= M.entry(s.j, s.a, k); return n; };
    const hit = s => {
      const n = { ...s, p: s.p.slice(), q: s.q.slice() }, a = s.a, j = s.j, d = dmgOf(s, a, j), th = M.E[j][a].d;
      const pa = M.D[a][j].pr, pb = M.E[j][a].pr, first = pa !== pb ? pa > pb : M.fast[a][j];
      if (first) { n.q[j] -= d; if (n.q[j] > 0) n.p[a] -= th; } else { n.p[a] -= th; if (n.p[a] > 0) n.q[j] -= d; }
      if (n.q[j] <= 0 && n.p[a] > 0) n.j = nextEnemy(n);
      return n;
    };
    const moves = s => {
      const L = [], livre = s.a < 0 || s.p[s.a] <= 0;
      if (!livre) L.push(hit(s));
      s.p.forEach((h, k) => { if (h > 0 && k !== s.a) L.push(livre ? enter(s, k) : sw(s, k)); });
      if (livre) for (const n of L) if (n.q[n.j] <= 0) n.j = nextEnemy(n);
      return L;
    };
    const fim = s => s.j < 0 || s.q.every(h => h <= 0) || s.p.every(h => h <= 0);
    const solve = s0 => {
      let beam = [s0], best = -9;
      for (let t = 0; t < 45 && beam.length; t++) {
        const nx = new Map();
        for (const s of beam) {
          if (fim(s)) { best = Math.max(best, nota(s)); continue; }
          for (const n of moves(s)) { const k = `${n.a}|${n.j}|${n.p.map(h => Math.max(0, Math.round(h / 8)))}|${n.q.map(h => Math.max(0, Math.round(h / 8)))}`; if (!nx.has(k)) nx.set(k, n); }
        }
        beam = [...nx.values()].map(s => [guia(s), s]).sort((x, y) => y[0] - x[0]).slice(0, 24).map(x => x[1]);
      }
      for (const s of beam) best = Math.max(best, nota(s));
      return best;
    };
    const s0 = { a: a0, j: j0, p: P.map(p => p.hp), q: Q.map(q => q.hp), out: 0 }, R = {};
    if (a0 >= 0) R.stay = solve(hit(s0));
    P.forEach((p, k) => { if (k !== a0 && p.hp > 0) R[Pi[k]] = solve(a0 >= 0 ? sw(s0, k) : enter(s0, k)); });
    return R;
  }
  const teamPlanOn = () => { const b = SCENE.currentBattle; return CONFIG.planoDeTime && b && !b.double && (!!b.trainer || !!SCENE.getEnemyField()[0]?.isBoss?.()) && !eternaPhase(SCENE.getEnemyField()[0]); };

  function battlePlanCore() {
    if (!sceneOK() || SCENE.currentBattle?.double) return null;
    const me = SCENE.getPlayerField()[0];
    const e = SCENE.getEnemyField().filter(x => x && !x.isFainted())[0];
    if (!me || !e) return null;
    checkLastHit(me, e);
    const usable = me.getMoveset().map((pm, i) => ({ pm, i, mv: pm?.getMove() })).filter(x => {
      try { return x.pm && x.pm.isUsable(me, false, true)[0]; } catch { return !!x.pm; }
    });
    // o treinador vai trocar? então o golpe acerta quem entra
    const pred = predictSwitch(e);
    if (pred && ctx.predLogged !== `${SCENE.currentBattle?.turn}:${pred.id}`) {
      ctx.predLogged = `${SCENE.currentBattle?.turn}:${pred.id}`;
      log(`Prevejo que o treinador troca ${e.name} por ${pred.name}; escolhendo golpe contra ${pred.name}.`);
    }
    const tgt = pred || e;
    if (willTera(tgt) && ctx.teraLogged !== tgt.id) { ctx.teraLogged = tgt.id; try { log(`${tgt.name} vai terastalizar (tipo ${tgt.getTeraType()}); calculando com o tipo novo.`); } catch {} }
    let best = null;
    withTera(tgt, () => { for (const x of usable) { const v = moveValue(me, tgt, x.mv); if (!best || v.sc > best.sc) best = { ...v, i: x.i, mv: x.mv }; } });
    if (!best) return null;
    if (pred) {
      try { log(`  T: ${me.name} usa ${best.mv.name} esperando ${pred.name} (~${Math.round(best.dmg)} dano)`); } catch {}
      return { type: "move", slot: best.i };
    }
    // dano que vou levar: golpe provável do inimigo (IA do jogo), não só o mais forte
    const et = withTera(e, () => enemyThreat(e, me));
    const threat = et.pKo >= 0.99 ? Math.max(et.max, me.hp) : et.exp;
    if (et.top && ctx.etLogged !== `${SCENE.currentBattle?.turn}:${e.id}`) {
      ctx.etLogged = `${SCENE.currentBattle?.turn}:${e.id}`;
      if (recharging(e)) log(`  ${e.name} está recarregando (Eternabeam/Hyper Beam): não age neste turno.`);
      else try { log(`  ${e.name} deve usar ${et.top.mv.name} (~${Math.round(et.top.p * 100)}%)${et.pKo > 0 ? `; chance de me derrubar ${Math.round(et.pKo * 100)}%` : ""}.`); } catch {}
    }
    // v0.24.13: inimigo no 1º turno em campo com First Impression/Fake Out que me derruba: Protect gasta o golpe dele
    // (no turno seguinte esse golpe falha). Comum em quem sai e volta sozinho (Golisopod com Emergency Exit).
    if (et.top && [660, 252].includes(et.top.mv?.id) && et.pKo >= 0.5 && firstTurnOf(e)) {
      const pr = usable.find(x => PROTECT_IDS.has(x.mv?.id));
      const wvT = `${SCENE.currentBattle?.waveIndex}:${SCENE.currentBattle?.turn}`;
      if (pr && ctx.protFI !== wvT && !recharging(me)) { ctx.protFI = wvT; return { type: "move", slot: pr.i, why: `${e.name} acabou de entrar e ia derrubar ${me.name} com ${et.top.mv.name}; ${pr.mv.name} faz o golpe dele falhar.` }; }
    }
    const tKill = best.dmg > 0 ? Math.ceil(e.hp / best.dmg) : 99;
    let tDie = threat > 0 ? Math.ceil(me.hp / threat) : 99;
    if (et.top && hasRecharge(et.top.mv) && et.top.p >= 0.6 && tDie >= 2) {   // v0.24.9: bate, recarrega, bate...
      tDie = rechargeTurns(tDie);
      if (ctx.rcLogged !== `${SCENE.currentBattle?.turn}:${e.id}`) { ctx.rcLogged = `${SCENE.currentBattle?.turn}:${e.id}`; log(`  ${e.name} recarrega depois de ${et.top.mv.name}: aguento ${tDie} turnos.`); }
    }
    if (recharging(e)) tDie += 1;                                  // Hyper Beam/Eternabeam: o inimigo perde o próximo turno
    const ePh = eternaPhase(e);
    if (ePh && ctx.eternaLogged !== ePh) { ctx.eternaLogged = ePh; log(ePh === 1 ? "Chefe final, fase 1: sono/paralisia e buffs com segurança (os buffs continuam na fase 2)." : "Chefe final, fase 2 (Eternamax): bater forte e rápido, ele rouba itens a cada turno."); }
    let eMove = null; try { eMove = withTera(e, () => threatMove(e, me))?.mv || null; } catch {}
    const faster = movesFirst(me, best.mv, e, eMove);
    const winning = faster ? tKill <= tDie : tKill < tDie;

    // 0-) v0.22.4: inimigo no ar/subterrâneo/debaixo d'água (Bounce, Fly, Dig, Dive, Phantom Force)
    try { const sp = semiPlan(me, e, usable, { faster, et, best }); if (sp) return sp; } catch (err) { console.warn(err); }
    // 0) vai morrer antes de agir: golpe de prioridade que derruba (Quick Attack, Aqua Jet, Sucker Punch...)
    if (!faster && tDie <= 1) {
      for (const x of usable) {
        if (!x.mv || x.mv.category === 2 || !(x.mv.priority > 0)) continue;
        const v = moveValue(me, e, x.mv);
        if (v.dmg >= e.hp) return { type: "move", slot: x.i, why: `${me.name} usa ${x.mv.name} (prioridade) pra derrubar ${e.name} antes.` };
      }
    }
    // 1) perdendo feio: troca por quem aguenta e vence (uma vez por onda)
    const wv = SCENE.currentBattle?.waveIndex || 0;
    const maxSw = isKeyWave(wv) ? 3 : 1;
    if (ctx.swWave !== wv) { ctx.swWave = wv; ctx.swCount = 0; }
    // Regenerator: sair cura 1/3 da vida, então vale trocar mais cedo quando está perdendo
    const regen = hasAb(me, AB.REGENERATOR) && me.hp < me.getMaxHp() * 0.6;
    // Sacrificar: se ele já está quase sem vida (ou age antes e ainda tira bom pedaço), trocar só faz o reserva
    // levar o golpe de graça; deixar cair dá a entrada livre pro próximo.
    let sacrifice = false;
    try {
      const lowHp = me.hp < me.getMaxHp() * 0.3 && !regen;
      // só vale se ele já está abaixo da metade: com vida cheia (ex.: Mega Delphox 100% contra Crunch super efetivo
      // do Mega Gyarados, log da noite 13/12) é melhor trocar pra quem resiste do que perder o melhor Pokémon
      const chipFirst = faster && best.dmg >= e.hp * 0.4 && me.hp < me.getMaxHp() * 0.5;
      if (!winning && tDie <= 1 && (lowHp || chipFirst) && reserveValue(me, SCENE.getPlayerParty()) === 0) {
        sacrifice = true;
        if (ctx.sacLogged !== `${wv}:${me.id}`) { ctx.sacLogged = `${wv}:${me.id}`; log(`${me.name} ${lowHp ? "está quase sem vida" : "ainda bate antes"}: não troca (o próximo entra de graça quando ele cair).`); }
      }
    } catch {}
    // v0.23: vai cair de qualquer jeito e o ataque não derruba: a última ação vale mais como status/armadilha
    // (paralisar/queimar/Toxic no ás, Stealth Rock contra treinador com reserva) do que um golpe fraco
    if (sacrifice && faster && best.dmg < e.hp) {
      try {
        const left = e.hp / Math.max(1, e.getMaxHp());
        const hz = SCENE.currentBattle?.trainer ? hazardPick(me, e, usable, { tDie: 9, tKill: 9 }) : null;
        if (hz && !HAZARD_CLEAR.has(hz.mv?.id) && best.dmg < e.hp * 0.5) return { type: "move", slot: hz.i, why: `${me.name} vai cair: deixa ${hz.mv.name} pro resto do time.` };
        if (left > 0.5 && best.dmg < e.hp * 0.4) {
          const st = statusMovePick(me, e, usable, { faster: true, tKill: 9, boss: !!e.isBoss?.() });
          if (st) return { type: "move", slot: st.i, why: `${me.name} vai cair: usa ${st.mv.name} em ${e.name} (${st.kind}) pra ajudar quem entra.` };
        }
      } catch (err) { console.warn(err); }
    }
    let plano = null;
    if (teamPlanOn() && !me.isTrapped?.()) { try { plano = teamPlan(0); } catch (err) { console.warn("plano", err); } }
    if (plano) {
      const k = Object.keys(plano).filter(x => x !== "stay").sort((x, y) => plano[y] - plano[x])[0];
      // cada troca na mesma onda exige uma vantagem maior, pra não ficar no vai e volta
      if (k !== undefined && ctx.swCount < 8 && plano[k] > plano.stay + 0.04 + 0.02 * ctx.swCount) {
        ctx.swCount++;
        const nm = SCENE.getPlayerParty()[k].name, pc = v => v >= 1 ? `vence com ${Math.round((v - 1) * 100)}% do time` : `perde com ${Math.round(Math.max(0, v) * 100)}% da luta feita`;
        return { type: "switch", target: +k, why: `Plano: ${me.name} contra ${e.name} ${pc(plano.stay)}; com ${nm} ${pc(plano[k])}. Trocando.` };
      }
    }
    if (!plano && !sacrifice && !winning && (tDie <= 1 || (regen && tDie <= 2)) && ctx.swCount < maxSw) {
      let cand = null;
      SCENE.getPlayerParty().forEach((p, i) => {
        if (i === 0 || p.isFainted()) return;
        const th = entryThreat(e, p);
        const die = th > 0 ? Math.ceil((p.hp - hazardDamage(p)) / th) : 99;
        if (die < 2) return;                              // precisa aguentar o golpe da entrada
        let dmg = 0;
        for (const pm of p.getMoveset()) { const mv = pm?.getMove(); if (mv) dmg = Math.max(dmg, moveValue(p, e, mv).dmg); }
        const kill = dmg > 0 ? Math.ceil(e.hp / dmg) : 99;
        const margin = die - 1 - kill - reserveValue(p, SCENE.getPlayerParty()) * 0.5;   // -1: a troca gasta um turno; guarda a resposta pro ás
        if (margin >= 0 && (!cand || margin > cand.margin)) cand = { i, margin, name: p.name };
      });
      if (cand) ctx.swCount++;
      if (cand) return { type: "switch", target: cand.i, why: `${me.name} vai perder pra ${e.name}; trocando por ${cand.name}.` };
    }

    const boss = !!e.isBoss?.();
    // Fake Out no primeiro turno: dano grátis e o inimigo não age (não vale se já derruba antes)
    { const fo = usable.find(x => x.mv?.id === MV.FAKE_OUT);
      if (fo && fakeOutOk(me, e, fo) && !(faster && tKill <= 1) && !(tDie <= 1 && !movesFirst(me, fo.mv, e, eMove) )) return { type: "move", slot: fo.i, why: `${me.name} usa ${fo.mv.name} no primeiro turno (${e.name} não age).` }; }
    // 0a) Terastalizar se compensa
    try { const tp = teraPlan(me, e, usable, { tKill, tDie, dmg: best.dmg }); if (tp) return { type: "tera", slot: tp.slot, why: tp.why }; } catch (err) { console.warn(err); }
    // 0b) cura (Roost, Recover...) quando está machucado e a cura supera o dano que leva
    const hp = healPick(me, usable, threat, faster, tKill);
    if (hp) return { type: "move", slot: hp.i, why: `${me.name} usa ${hp.mv.name} pra se curar (${me.hp}/${me.getMaxHp()}).` };
    // 1b) status que vira a luta: dormir, paralisar quem é mais rápido, queimar atacante físico, Toxic/Leech Seed em chefe
    if (tDie >= 2 && tKill >= 2 && (boss || tKill >= 3 || !winning)) {
      const st = statusMovePick(me, e, usable, { faster, tKill, boss });
      if (st) return { type: "move", slot: st.i, why: `Usando ${st.mv.name} em ${e.name} (${st.kind}).` };
    }
    // 1b2) inimigo buffado: Haze/Clear Smog/Roar
    try { const br = boostReact(me, e, usable, { tDie, tKill, faster }); if (br) return { type: "move", slot: br.i, why: br.why }; } catch (err) { console.warn(err); }
    // 1c) armadilhas contra treinador (ou limpar as nossas) e clima/terreno que vira a luta
    try { const hz = hazardPick(me, e, usable, { tDie, tKill }); if (hz) return { type: "move", slot: hz.i, why: hz.why }; } catch (err) { console.warn(err); }
    try { const wx = weatherPick(me, e, usable, { tDie, tKill, faster }, best.mv, eMove); if (wx) return { type: "move", slot: wx.i, why: wx.why }; } catch (err) { console.warn(err); }
    // 2) seguro: usa golpe de buff (Swords Dance, Nasty Plot, Calm Mind...) antes de atacar (chefe: vale mais)
    // inimigo selvagem fraco que quase não machuca + buff que continua na próxima onda: aproveita pra acumular
    const farmSetup = buffsCarry() && tDie >= 5 && !SCENE.currentBattle?.trainer;
    const carryCase = farmSetup || ePh === 1;               // buff que vale além desta luta
    if ((tDie >= 2 && tKill >= 2) || farmSetup) {
      let bestSet = null;
      for (const x of usable) {
        if (x.mv?.category !== 2) continue;
        const v = setupValue(me, e, x.mv, me.getMoveset().map(pm => pm?.getMove()).filter(Boolean), boss);
        if (v < 1) continue;
        // conta de corrida: o buff tem que fazer ganhar mais rápido sem morrer no caminho
        let race = null; try { race = setupRace(me, e, x, tKill, tDie, winning); } catch {}
        const ok = race ? race.ok : ((tDie >= 3 || (boss && tDie >= 2)));
        if (!ok && !(carryCase && tDie >= (farmSetup ? 5 : 2))) continue;
        if (!bestSet || v > bestSet.v) bestSet = { ...x, v, race };
      }
      if (bestSet) return { type: "move", slot: bestSet.i, why: `Usando ${bestSet.mv.name} (buff)${bestSet.race ? `: depois derruba em ${bestSet.race.k2} (agora ${tKill}), aguento ${tDie}` : ""}.` };
    }
    try {
      const mvName = me.getMoveset()[best.i]?.getMove()?.name;
      log(`  T: ${me.name} (${me.hp}/${me.getMaxHp()}) usa ${mvName} em ${e.name} (${e.hp}/${e.getMaxHp()}): ~${Math.round(best.dmg)} dano | mata em ${tKill}, morre em ${tDie}, ${faster ? "mais rápido" : "mais lento"}`);
    } catch {}
    try { ctx.lastHit = { wv: SCENE.currentBattle?.waveIndex, turn: SCENE.currentBattle?.turn, me: me.id, e: e.id, mid: me.getMoveset()[best.i]?.getMove()?.id, name: me.getMoveset()[best.i]?.getMove()?.name, pred: best.dmg, hp: e.hp, slot: best.i, pp: me.getMoveset()[best.i]?.ppUsed }; } catch {}
    return { type: "move", slot: best.i };
  }



  // ---------------- v0.18: prever o golpe do inimigo (mesma IA do jogo) ----------------
  // O jogo: se algum golpe derruba seu Pokémon, só considera esses. Depois ordena por "benefício" (x efetividade x STAB).
  // Treinador/chefe (IA SMART): pula pro próximo golpe com chance = (nota do próximo / nota do atual) x 50%.
  // Selvagem (SMART_RANDOM): pula com chance 3/8. Aqui calculamos a chance de cada golpe sem gastar a sorte do jogo.
  function enemyMoveDist(e, tgt) {
    let pool = [];
    try { pool = e.getMoveset().filter(pm => { try { return pm && pm.isUsable(e, false, true)[0]; } catch { return !!pm; } }); } catch { return []; }
    let cand = pool.map(pm => ({ mv: pm.getMove() })).filter(c => c.mv);
    if (!cand.length) return [];
    for (const c of cand) { c.fail = moveFails(e, tgt, c.mv); c.d = c.mv.category === 2 || c.fail ? 0 : (simDamage(tgt, e, c.mv, 1) || 0); }
    if (cand.length === 1) return [{ ...cand[0], p: 1, ko: cand[0].d >= tgt.hp }];
    if (cand.some(c => !c.fail)) cand = cand.filter(c => !c.fail);   // golpe que falha tem nota -20: a IA não chega nele
    if (cand.length === 1) return [{ ...cand[0], p: 1, ko: cand[0].d >= tgt.hp }];
    const ko = cand.filter(c => c.mv.category !== 2 && c.d >= tgt.hp);
    if (ko.length) cand = ko;
    for (const c of cand) {
      let sc = 0;
      try { sc = c.mv.getUserBenefitScore(e, tgt, c.mv) + c.mv.getTargetBenefitScore(e, tgt, c.mv); } catch { sc = c.d; }
      if (!Number.isFinite(sc)) sc = 0;
      if (c.fail) { c.s = -20; continue; }
      if (c.mv.category !== 2) {
        let eff = 1;
        try { eff = tgt.getMoveEffectiveness(e, c.mv, !tgt.waveData?.abilityRevealed, undefined, undefined, true); } catch {}
        sc *= typeof eff === "number" ? eff : 1;
        if (isType(e, c.mv.type)) sc *= 1.5;
        if (!sc) sc = -20;
      }
      c.s = sc;
    }
    cand.sort((a, b) => b.s - a.s);
    const smart = e.aiType === 2 || e.isBoss?.() || !!SCENE.currentBattle?.trainer;
    let reach = 1;
    cand.forEach((c, i) => {
      let adv = 0;
      if (i < cand.length - 1) {
        if (smart) { const r = cand[i + 1].s / c.s; adv = r >= 0 ? Math.min(1, Math.round(r * 50) / 100) : 0; }
        else adv = 3 / 8;
      }
      c.p = reach * (1 - adv); reach *= adv;
      c.ko = c.d >= tgt.hp;
    });
    return cand;
  }
  // Dano esperado por turno (mistura média e pior caso) + chance de derrubar já
  function enemyThreat(e, tgt) {
    const dist = enemyMoveDist(e, tgt);
    if (!dist.length) return { exp: threatOf(e, tgt), max: threatOf(e, tgt), pKo: 0, top: null };
    let exp = 0, max = 0, pKo = 0;
    for (const c of dist) { exp += c.p * c.d; max = Math.max(max, c.d); if (c.ko) pKo += c.p; }
    const top = dist.slice().sort((a, b) => b.p - a.p)[0];
    return { exp: 0.6 * exp + 0.4 * max, max, pKo, top };
  }

  // ---------------- v0.18: buff com conta de corrida (2+ turnos à frente) ----------------
  // Simula os estágios do buff no próprio Pokémon (o jogo recalcula dano e velocidade) e vê se compensa:
  // gastar 1 turno buffando tem que fazer derrubar mais rápido (ou virar uma luta perdida) sem morrer no caminho.
  function setupRace(me, e, x, tKill, tDie, winning) {
    const fx = statEffects(x.mv).self;
    const keys = Object.keys(fx).filter(k => fx[k] > 0);
    if (!keys.length) return null;
    const st = me.summonData?.statStages;
    if (!Array.isArray(st)) return null;
    const old = st.slice();
    let dmg = 0, fast = false;
    try {
      for (const k of keys) { const i = +k - 1; if (i >= 0 && i < st.length) st[i] = Math.min(6, st[i] + Math.round(fx[k])); }
      for (const pm of me.getMoveset()) { const mv = pm?.getMove(); if (!mv || mv.category === 2) continue; try { if (!pm.isUsable(me, false, true)[0]) continue; } catch {} dmg = Math.max(dmg, moveValue(me, e, mv).dmg); }
      fast = outspeeds(me, e);
    } finally { for (let i = 0; i < old.length; i++) st[i] = old[i]; }
    const k2 = dmg > 0 ? Math.ceil(e.hp / dmg) : 99;
    const hits = fast ? k2 : k2 + 1;                      // golpes que levo: o turno do buff + até derrubar
    const survive = tDie > hits;
    const better = 1 + k2 < tKill || (!winning && survive);
    return { k2, fast, ok: survive && better };
  }

  // ---------------- v0.18: pensar no time inteiro do treinador ----------------
  // Quanto custa gastar p agora: se p é a única boa resposta pra um Pokémon que o treinador ainda vai mandar
  // (principalmente o "ás", o de nível mais alto), vale guardar p.
  function reserveValue(p, party) {
    try {
      if (!SCENE.currentBattle?.trainer) return 0;
      const bench = SCENE.getEnemyParty().filter(x => x && !x.isFainted() && !(x.isOnField && x.isOnField()));
      if (!bench.length) return 0;
      // v0.21: o ás é o chefe/lendário (chefes da 115/165 trazem Dialga, Mewtwo, Rayquaza...), senão o de nível e status maiores
      const aceScore = x => { const sp = x.species || {}; let v = (x.level || 0) * 10 + statSum(x) / 10; try { if (x.isBoss?.()) v += 5000; } catch {} if (sp.legendary || sp.subLegendary || sp.mythical) v += 3000; return v; };
      const ace = bench.slice().sort((a, b) => aceScore(b) - aceScore(a))[0];
      const keyFight = KEY_WAVES.has(SCENE.currentBattle?.waveIndex || 0);
      let v = 0;
      for (const eb of bench) {
        const mine = matchup(p, eb);
        if (mine <= 0) continue;
        let second = -99;
        for (const q of party) if (q !== p && !q.isFainted()) second = Math.max(second, matchup(q, eb));
        if (mine - second >= 3) v += (eb === ace ? 2 : 1) * (keyFight ? 2 : 1);
      }
      return v;
    } catch { return 0; }
  }


  // ---------------- v0.19: reagir a buff do inimigo ----------------
  // Inimigo com +2 ou mais em ataque/atq. esp./velocidade (Swords Dance, Dragon Dance, escudo de chefe quebrado...):
  // Haze/Clear Smog zeram, Roar/Whirlwind/Dragon Tail/Circle Throw tiram ele de campo (só treinador com reserva).
  const BOOST_CLEAR = { 114: "haze", 499: "smog", 576: "topsy", 46: "phaze", 18: "phaze", 525: "phaze", 509: "phaze" };
  function boostReact(me, e, usable, info) {
    const st = i => { try { return e.getStatStage(i); } catch { return 0; } };
    let off = Math.max(0, st(1)) + Math.max(0, st(3)) + Math.max(0, st(5));
    // v0.23: defesa buffada do lado que eu bato (Cosmic Power do Eternatus, Iron Defense, Calm Mind, escudo do chefe)
    // também conta quando eu não derrubo logo
    let myDef = 2; try { myDef = me.getStat(1) >= me.getStat(3) ? 2 : 4; } catch {}
    if (Math.max(0, st(myDef)) >= 2 && info.tKill >= 3) off += Math.max(0, st(myDef));
    if (off < 2) return null;
    if (info.faster && info.tKill <= 1) return null;                    // derruba antes: nem precisa
    let bench = 0; try { bench = SCENE.getEnemyParty().filter(p => p && !p.isFainted() && !p.isOnField()).length; } catch {}
    const trainer = !!SCENE.currentBattle?.trainer;
    let best = null;
    for (const x of usable) {
      const k = BOOST_CLEAR[x.mv?.id]; if (!k) continue;
      if (k === "phaze" && (!trainer || !bench || e.isBoss?.())) continue;
      if (k === "smog" && !(simDamage(e, me, x.mv) > 0)) continue;
      if (k === "phaze" && x.mv.category !== 2 && !(simDamage(e, me, x.mv) > 0)) continue;
      const v = k === "smog" ? 3 : k === "topsy" ? 2.5 : k === "haze" ? 2 : 1.5;
      if (!best || v > best.v) best = { ...x, v, k };
    }
    if (!best) return null;
    if (info.tDie <= 1 && !movesFirst(me, best.mv, e, null)) return null;  // cairia antes de usar
    return { ...best, why: `${e.name} está com +${off} de buff; ${me.name} usa ${best.mv.name} pra tirar.` };
  }

  // ---------------- tipos / status ----------------
  const T = { NORMAL: 0, FIGHTING: 1, FLYING: 2, POISON: 3, GROUND: 4, ROCK: 5, BUG: 6, GHOST: 7, STEEL: 8, FIRE: 9, WATER: 10, GRASS: 11, ELECTRIC: 12, PSYCHIC: 13, ICE: 14, DRAGON: 15, DARK: 16, FAIRY: 17 };
  const isType = (p, t) => { try { return p.isOfType ? p.isOfType(t) : (p.getTypes() || []).includes(t); } catch { return false; } };
  const mvName = mv => (mv?.name || "").toLowerCase().replace(/\s*\([a-z]\)\s*$/i, "");
  const STATUS_MOVES = {
    sleep: ["spore", "sleep powder", "hypnosis", "sing", "lovely kiss", "grass whistle", "dark void", "yawn"],
    para: ["thunder wave", "stun spore", "glare", "nuzzle"],
    burn: ["will-o-wisp"],
    toxic: ["toxic", "poison powder"],
    seed: ["leech seed"],
  };
  // ids de habilidade do jogo (o nome vem traduzido, o id não muda)
  const AB = { SPEED_BOOST: 3, INTIMIDATE: 22, REGENERATOR: 144, MOXIE: 153, SYNCHRONIZE: 28, GUTS: 62, MARVEL_SCALE: 63, POISON_HEAL: 90, SKILL_LINK: 92, QUICK_FEET: 95, TOXIC_BOOST: 137, FLARE_BOOST: 138, MAGIC_BOUNCE: 156, GOOD_AS_GOLD: 283 };
  const hasAb = (p, id) => { try { return typeof p.hasAbility === "function" ? !!p.hasAbility(id) : p.getAbility()?.id === id; } catch { return false; } };
  const POWDER = ["spore", "sleep powder", "stun spore", "poison powder"];
  // Golpe de status que vale a pena agora (lento demais, chefe, inimigo físico...). Uma tentativa por tipo de status por onda.
  function statusMovePick(me, e, usable, ctxInfo) {
    if (!e || e.status?.effect) return null;
    const wv = SCENE.currentBattle?.waveIndex || 0;
    if (ctx.stWave !== wv) { ctx.stWave = wv; ctx.stUsed = new Set(); }
    let ePhys = true;
    try {
      let bp = 0, bs = 0;
      for (const pm of e.getMoveset()) { const mv = pm?.getMove(); if (!mv || mv.category === 2) continue; const d = simDamage(me, e, mv) || 0; if (mv.category === 0) bp = Math.max(bp, d); else bs = Math.max(bs, d); }
      ePhys = bp >= bs;
    } catch {}
    const cands = [];
    for (const x of usable) {
      const n = mvName(x.mv);
      if (!x.mv || x.mv.category !== 2) continue;
      if (x.mv.accuracy > 0 && x.mv.accuracy < 75) continue;
      if (POWDER.includes(n) && isType(e, T.GRASS)) continue;
      let kind = null;
      for (const k in STATUS_MOVES) if (STATUS_MOVES[k].includes(n)) kind = k;
      if (!kind || ctx.stUsed.has(kind)) continue;
      let v = 0;
      if (kind === "sleep") v = 100;
      if (kind === "para" && !isType(e, T.ELECTRIC) && !(n === "thunder wave" && isType(e, T.GROUND)) && !ctxInfo.faster) v = 80;
      if (kind === "burn" && !isType(e, T.FIRE) && ePhys) v = 70;
      if (kind === "toxic" && !isType(e, T.POISON) && !isType(e, T.STEEL) && (ctxInfo.boss || ctxInfo.tKill >= 4)) v = 60;
      if (kind === "seed" && !isType(e, T.GRASS) && (ctxInfo.boss || ctxInfo.tKill >= 4)) { try { if (e.getTag && e.getTag("SEEDED")) v = 0; else v = 50; } catch { v = 50; } }
      if (eternaPhase(e) === 1 && (kind === "toxic" || kind === "seed")) v = 0;   // Eternatus cura tudo ao mudar de fase
      // habilidades: o próprio jogo diz se o status pega (Insomnia, Limber, Water Veil, Immunity, Purifying Salt, terreno...)
      const SE = { sleep: 4, para: 3, burn: 6, toxic: 2 };
      if (v > 0 && SE[kind] && typeof e.canSetStatus === "function") { try { if (!e.canSetStatus(SE[kind], true, false, me)) v = 0; } catch {} }
      // habilidades que gostam de status ou devolvem: Guts, Quick Feet, Marvel Scale, Toxic Boost, Flare Boost, Poison Heal, Synchronize
      if (v > 0 && [AB.GUTS, AB.QUICK_FEET, AB.MARVEL_SCALE, AB.TOXIC_BOOST, AB.FLARE_BOOST, AB.POISON_HEAL, AB.SYNCHRONIZE].some(id => hasAb(e, id))) v = 0;
      if (v > 0 && (hasAb(e, AB.MAGIC_BOUNCE) || hasAb(e, AB.GOOD_AS_GOLD))) v = 0;   // golpe de status volta ou não pega
      if (v > 0) cands.push({ ...x, kind, v });
    }
    cands.sort((a, b) => b.v - a.v);
    if (!cands.length) return null;
    ctx.stUsed.add(cands[0].kind);
    return cands[0];
  }

  // ---------------- v0.17: golpes por id (o nome vem traduzido; o id não muda) ----------------
  const MV = { FAKE_OUT: 252, STEALTH_ROCK: 446, SPIKES: 191, TOXIC_SPIKES: 390, STICKY_WEB: 564 };
  // v0.24.13: 884/940 estavam errados (940 é Thunderclap, um ataque); Silk Trap é 883 e Burning Bulwark 939 (enum MoveId)
  const PROTECT_IDS = new Set([182, 197, 596, 588, 661, 883, 939, 792]);          // Protect, Detect, Spiky Shield, King's Shield...
  const HAZARD_MOVES = { 446: "STEALTH_ROCK", 191: "SPIKES", 390: "TOXIC_SPIKES", 564: "STICKY_WEB" };
  const HAZARD_MAX = { STEALTH_ROCK: 1, SPIKES: 3, TOXIC_SPIKES: 2, STICKY_WEB: 1 };
  const HAZARD_CLEAR = new Set([229, 432, 898, 914]);                              // Rapid Spin, Defog, Mortal Spin, Tidy Up
  const WEATHER_MOVES = { 241: 1, 240: 2, 201: 3, 258: 4, 915: 5 };                // golpe -> clima (1 sol, 2 chuva, 3 areia, 4 granizo, 5 neve)
  const TERRAIN_MOVES = { 581: 1, 604: 2, 580: 3, 678: 4 };                         // golpe -> terreno (1 névoa, 2 elétrico, 3 grama, 4 psíquico)
  const WEATHER_SPEED_AB = { 1: 34, 2: 33, 3: 146, 4: 202, 5: 202 };              // Chlorophyll, Swift Swim, Sand Rush, Slush Rush
  const AB2 = { INNER_FOCUS: 39, MAGIC_GUARD: 98, SURGE_SURFER: 207, SOLAR_POWER: 94, SAND_FORCE: 159 };
  const curWeather = () => { try { return SCENE.arena?.weather?.weatherType || 0; } catch { return 0; } };
  const curTerrain = () => { try { return SCENE.arena?.terrain?.terrainType || 0; } catch { return 0; } };
  const isFinalBoss = () => { try { return !!SCENE.currentBattle?.isClassicFinalBoss; } catch { return false; } };
  const firstTurnOf = p => { try { return p.summonData?.waveTurnCount === 1; } catch { return false; } };
  const recharging = p => { try { return !!(p.getTag && p.getTag("RECHARGING")); } catch { return false; } };
  const grounded = p => { try { return p.isGrounded ? p.isGrounded() : true; } catch { return true; } };

  // Valor extra de golpes que o bot sabe usar fora do "bater": cura, sono/paralisia, armadilha, clima, Protect, Fake Out
  function utilityValue(p, moves) {
    let v = 0; const seen = new Set();
    const add = (k, x) => { if (!seen.has(k)) { seen.add(k); v += x; } };
    for (const mv of moves) {
      if (!mv) continue;
      const id = mv.id, n = mvName(mv);
      try { if (mv.category === 2 && mv.hasAttr && mv.hasAttr("HealAttr") && !mv.hasAttr("HealOnAllyAttr")) add("heal", 15); } catch {}
      if (STATUS_MOVES.sleep.includes(n)) add("sleep", 14);
      else if (STATUS_MOVES.para.includes(n) || STATUS_MOVES.burn.includes(n)) add("cripple", 8);
      if (HAZARD_MOVES[id]) add("hazard", id === MV.STEALTH_ROCK ? 8 : 5);
      if (WEATHER_MOVES[id] && hasAb(p, WEATHER_SPEED_AB[WEATHER_MOVES[id]])) add("wx", 14);
      if (PROTECT_IDS.has(id)) add("protect", 5);
      if (id === MV.FAKE_OUT) add("fakeout", 6);
    }
    return v;
  }

  // ---------------- armadilhas (Stealth Rock, Spikes) ----------------
  // Dano que p leva ao entrar (lado do jogador = 1, inimigo = 2)
  function hazardDamage(p) {
    try {
      const a = SCENE.arena; if (!a?.getTagOnSide || hasAb(p, AB2.MAGIC_GUARD)) return 0;
      const side = p.isPlayer && p.isPlayer() ? 1 : 2;
      let r = 0;
      if (a.getTagOnSide("STEALTH_ROCK", side)) { let eff = 1; try { eff = p.getAttackTypeEffectiveness(T.ROCK, { ignoreStrongWinds: true }); } catch {} r += 0.125 * (typeof eff === "number" ? eff : 1); }
      const sp = a.getTagOnSide("SPIKES", side);
      if (sp && grounded(p)) r += 1 / (10 - 2 * (sp.layers || 1));
      return Math.floor(p.getMaxHp() * r);
    } catch { return 0; }
  }
  // Colocar armadilha contra treinador com vários Pokémon guardados (seguro), ou limpar as do nosso lado
  function hazardPick(me, e, usable, info) {
    if (!CONFIG.usarArmadilhas || info.tDie < 2) return null;
    const a = SCENE.arena; if (!a?.getTagOnSide) return null;
    // limpar: temos armadilha do nosso lado e reservas vivos
    try {
      const mine = ["STEALTH_ROCK", "SPIKES", "TOXIC_SPIKES", "STICKY_WEB"].some(k => a.getTagOnSide(k, 1));
      const bench = SCENE.getPlayerParty().filter(p => !p.isFainted() && !p.isOnField()).length;
      if (mine && bench >= 2 && info.tDie >= 3 && info.tKill >= 2) {
        const c = usable.find(x => HAZARD_CLEAR.has(x.mv?.id) && (simDamage(e, me, x.mv) ?? 1) !== 0);
        if (c) return { ...c, why: `${me.name} usa ${c.mv.name} pra limpar as armadilhas do nosso lado.` };
      }
    } catch {}
    if (!SCENE.currentBattle?.trainer) return null;
    let left = 0; try { left = SCENE.getEnemyParty().filter(p => p && !p.isFainted() && !p.isOnField()).length; } catch {}
    if (left < 2 || (info.tDie < 3 && left < 3)) return null;
    let best = null;
    for (const x of usable) {
      const k = HAZARD_MOVES[x.mv?.id]; if (!k) continue;
      let layers = 0; try { const t = a.getTagOnSide(k, 2); layers = t ? (t.layers || 1) : 0; } catch {}
      if (layers >= HAZARD_MAX[k]) continue;
      let v = k === "STEALTH_ROCK" ? 3 : k === "SPIKES" ? (layers ? 1.5 : 2) : k === "TOXIC_SPIKES" ? 1.5 : 1;
      v *= left;
      if (!best || v > best.v) best = { ...x, v, k };
    }
    return best && best.v >= 4 ? { ...best, why: `${me.name} coloca ${best.mv.name} (${left} Pokémon do treinador ainda vão entrar).` } : null;
  }

  // ---------------- clima e terreno ----------------
  // Usa Rain Dance/Sunny Day/Sandstorm/Snowscape/terrenos quando muda a luta: habilidade de velocidade
  // (Swift Swim, Chlorophyll...), golpe principal mais forte, golpe do inimigo mais fraco.
  function weatherPick(me, e, usable, info, myMove, eMove) {
    if (!CONFIG.usarClima || info.tDie < 3 || info.tKill < 2) return null;
    const cw = curWeather(), ct = curTerrain();
    if ([6, 7, 8].includes(cw)) return null;                    // clima forte de habilidade não muda
    const wv = SCENE.currentBattle?.waveIndex || 0;
    if (ctx.wxWave !== wv) { ctx.wxWave = wv; ctx.wxUsed = 0; }
    if (ctx.wxUsed >= 2) return null;
    const BOOST = { 1: T.FIRE, 2: T.WATER }, NERF = { 1: T.WATER, 2: T.FIRE };
    const myT = myMove?.type, eT = eMove?.type;
    let pick = null;
    for (const x of usable) {
      const id = x.mv?.id, wt = WEATHER_MOVES[id], tt = TERRAIN_MOVES[id];
      if (!wt && !tt) continue;
      let g = 0;
      if (wt) {
        if (wt === cw || (wt >= 4 && cw >= 4 && cw <= 5)) continue;
        if (hasAb(me, WEATHER_SPEED_AB[wt]) && !info.faster) g += 1;   // fica mais rápido que o inimigo
        if (myT === BOOST[wt]) g += 0.5;
        if (myT === NERF[cw]) g += 0.5;                                  // tira o clima que enfraquece meu golpe
        if (myT === BOOST[cw]) g -= 0.5;
        if (eT === NERF[wt]) g += 0.4;
        if (eT === BOOST[wt]) g -= 0.6;
        if (eT === NERF[cw]) g -= 0.4;
        if (wt === 1 && hasAb(me, AB2.SOLAR_POWER)) g += 0.3;
        if (wt === 3 && (isType(me, T.ROCK) || hasAb(me, AB2.SAND_FORCE))) g += 0.3;
        if (wt === 5 && isType(me, T.ICE)) g += 0.3;
        if (wt === 3 && ![T.ROCK, T.GROUND, T.STEEL].some(t => isType(me, t))) g -= 0.2;
        if (wt === 4 && !isType(me, T.ICE)) g -= 0.2;
      } else {
        if (tt === ct) continue;
        const gr = grounded(me);
        const TB = { 2: T.ELECTRIC, 3: T.GRASS, 4: T.PSYCHIC };
        if (gr && myT === TB[tt]) g += 0.4;
        if (gr && eT === TB[tt] && grounded(e)) g -= 0.4;
        if (tt === 2 && hasAb(me, AB2.SURGE_SURFER) && !info.faster) g += 1;
        if (tt === 1 && eT === T.DRAGON && gr) g += 0.4;
        if (tt === 3 && gr) g += 0.2;
        if (tt === 4 && gr && eMove && prioOf(e, eMove) > 0) g += 0.5;
      }
      if (g >= 0.8 && (!pick || g > pick.g)) pick = { ...x, g };
    }
    if (pick) { ctx.wxUsed++; pick.why = `${me.name} usa ${pick.mv.name}: o clima/terreno ajuda nessa luta.`; }
    return pick;
  }

  // ---------------- Fake Out (primeiro turno) ----------------
  function fakeOutOk(me, e, x) {
    if (!x || x.mv?.id !== MV.FAKE_OUT || !firstTurnOf(me) || !e) return false;
    if (hasAb(e, AB2.INNER_FOCUS) || e.isBoss?.()) return false;     // chefe/Inner Focus não recuam
    const d = simDamage(e, me, x.mv);
    return d === null || d > 0;                                       // Fantasma é imune
  }

  // ---------------- Eternatus (chefe final do Clássico) ----------------
  // Fase 1: não dá pra derrubar de vez (para no último escudo). Os buffs do seu Pokémon CONTINUAM na fase 2,
  // mas veneno/Leech Seed/status do Eternatus somem (ele cura tudo). Então: fase 1 = sono/paralisia + acumular buff
  // com segurança; fase 2 (dupla contra 1, Eternamax, Mini Black Hole rouba itens) = bater forte e rápido.
  const eternaPhase = e => { if (!isFinalBoss() || !e) return 0; try { return e.formIndex > 0 ? 2 : 1; } catch { return 1; } };

  // ---------------- treinar reservas ----------------
  // Em luta selvagem fácil (não chefe, onda comum), troca grátis pro Pokémon mais atrasado de nível que vence com folga.
  function trainTarget(fi) {
    if (!CONFIG.treinarReservas || SCENE.currentBattle?.double || SCENE.currentBattle?.trainer) return -1;
    const wv = SCENE.currentBattle?.waveIndex || 0;
    if (isKeyWave(wv) || SCENE.currentBattle?.mysteryEncounter) return -1;
    const me = SCENE.getPlayerField()[fi];
    const e = SCENE.getEnemyField().filter(x => x && !x.isFainted())[0];
    if (!me || !e || e.isBoss?.() || posStages(me) >= 2) return -1;
    try { if (CONFIG.capturarNovos && catchPlan()) return -1; } catch {}   // vai capturar: deixa a captura agir
    const party = SCENE.getPlayerParty();
    const top = Math.max(...party.filter(p => !p.isFainted()).map(p => p.level || 0));
    // v0.25: no começo o XP vai pro mais forte até ele bater no limite de nível da onda; só depois os atrasados treinam
    try { if (wv < 60 && top < SCENE.getMaxExpLevel()) return -1; } catch {}
    let best = -1, bestL = 1e9;
    party.forEach((p, i) => {
      if (i === fi || p.isFainted() || p.isOnField?.() || (p.level || 0) > top - Math.max(3, Math.min(8, Math.round(top * 0.2)))) return;
      if (p.hp < p.getMaxHp() * 0.6) return;
      let dmg = 0;
      for (const pm of p.getMoveset()) { const mv = pm?.getMove(); try { if (!pm || !pm.isUsable(p, false, true)[0]) continue; } catch {} if (mv) dmg = Math.max(dmg, moveValue(p, e, mv).dmg); }
      const th = threatOf(e, p);
      const kill = dmg > 0 ? Math.ceil(e.hp / dmg) : 99;
      const die = th > 0 ? Math.ceil((p.hp - hazardDamage(p)) / th) : 99;
      if (kill <= 3 && die >= kill + 2 && die >= 3 && (p.level || 0) < bestL) { bestL = p.level || 0; best = i; }
    });
    return best;
  }

  // ---------------- Memory Mushroom ----------------
  // Procura o golpe esquecido (de nível, de ovo ou TM já usado) que mais melhora o conjunto de golpes de alguém forte.
  function mushroomPlan() {
    if (!CONFIG.usarCogumelo || !sceneOK()) return null;
    const party = SCENE.getPlayerParty();
    const power = p => (p.level || 0) * 1000 + statSum(p);
    const rank = party.slice().sort((x, y) => power(y) - power(x));
    let best = null;
    for (const p of party) {
      if (!p || p.isFainted() || typeof p.getLearnableLevelMoves !== "function") continue;
      const ms = p.getMoveset().filter(Boolean);
      const PM = ms[0]?.constructor; if (!PM) continue;
      const cur = ms.map(pm => pm.getMove()).filter(Boolean);
      const base = movesetValue(p, cur);
      let list = []; try { list = p.getLearnableLevelMoves() || []; } catch {}
      list.forEach((lm, k) => {
        let mv = null; try { mv = new PM(lm[1]).getMove(); } catch {}
        if (!mv || /\(N\)\s*$/.test(mv.name || "")) return;
        let v = cur.length < 4 ? movesetValue(p, [...cur, mv]) : 0;
        for (let i = 0; i < cur.length; i++) v = Math.max(v, movesetValue(p, cur.map((m, j) => (j === i ? mv : m))));
        const gain = (v - base) / Math.max(30, base);
        const w = rank.indexOf(p) < 3 ? 1 : 0.6;
        if (gain >= 0.12 && (!best || gain * w > best.score)) best = { id: p.id, k, gain, score: gain * w, pn: p.name, mn: mv.name };
      });
    }
    return best;
  }

  // ---------------- escolha de bioma (Mapa) ----------------
  // Nota do bioma: quanto o time bate forte nos tipos que aparecem lá, quanto apanha, e quantos Pokémon novos tem.
  function biomeScore(id) {
    const enc = BIOME_POOL[id]; if (!enc) return null;
    const pool = enc.split(";").map(x => x.split(",").map(Number));
    const party = SCENE.getPlayerParty().filter(p => !p.isFainted());
    const power = p => (p.level || 0) * 1000 + statSum(p);
    const top = party.slice().sort((a, b) => power(b) - power(a)).slice(0, 3);
    const atk = new Set();
    for (const p of top) for (const pm of p.getMoveset()) { const mv = pm?.getMove(); if (mv && mv.category !== 2 && (mv.power || 0) > 0) atk.add(mv.type); }
    const dex = SCENE.gameData?.dexData || {};
    let off = 0, def = 0, ws = 0, fresh = 0;
    for (const [sp, w, t1, t2] of pool) {
      const dt = [t1, t2].filter(t => t >= 0); if (!dt.length) continue;
      let bo = 0; for (const t of atk) bo = Math.max(bo, effVs(t, dt));
      let bd = 0; for (const p of top) { let m = 0; for (const t of dt) m = Math.max(m, effVs(t, typesOf(p))); bd += m; }
      bd /= Math.max(1, top.length);
      off += w * Math.log2(Math.max(0.25, bo)); def += w * Math.log2(Math.max(0.25, bd)); ws += w;
      try { if (!dex[sp] || !dex[sp].caughtAttr) fresh += w; } catch {}
    }
    if (!ws) return null;
    return { sc: off / ws - 0.6 * def / ws + (CONFIG.capturarNovos ? 0.8 * fresh / ws : 0), fresh: fresh / ws };
  }
  function biomeChoice(labels) {
    const norm = x => String(x || "").toLowerCase().trim();
    let best = null;
    labels.forEach((lb, i) => {
      const id = Object.keys(BIOME_NAMES).find(k => BIOME_NAMES[k].some(n => norm(n) === norm(lb)));
      if (id === undefined) return;
      const r = biomeScore(+id); if (!r) return;
      if (!best || r.sc > best.sc) best = { i, sc: r.sc, name: lb, fresh: r.fresh };
    });
    return best;
  }

  const BIOME_NAMES = {"0":["Town","Cidade"],"1":["Plains","Planície"],"2":["Grassy Field","Campo Gramado"],"3":["Tall Grass","Grama Alta"],"4":["Metropolis","Metrópole"],"5":["Forest","Floresta"],"6":["Sea","Mar"],"7":["Swamp","Pântano"],"8":["Beach","Praia"],"9":["Lake","Lago"],"10":["Seabed","Fundo do Mar"],"11":["Mountain","Montanha"],"12":["Badlands","Terras Áridas"],"13":["Cave","Caverna"],"14":["Desert","Deserto"],"15":["Ice Cave","Caverna de Gelo"],"16":["Meadow","Prado"],"17":["Power Plant","Usina Elétrica"],"18":["Volcano","Vulcão"],"19":["Graveyard","Cemitério"],"20":["Dojo","Dojo"],"21":["Factory","Fábrica"],"22":["Ancient Ruins","Ruínas Antigas"],"23":["Wasteland","Terras Arrasadas"],"24":["Abyss","Abismo"],"25":["Space","Espaço"],"26":["Construction Site","Canteiro de Obras"],"27":["Jungle","Selva"],"28":["Fairy Cave","Caverna das Fadas"],"29":["Temple","Templo"],"30":["Slum","Favela"],"31":["Snowy Forest","Floresta Nevada"],"40":["Island","Ilha"],"41":["Laboratory","Laboratório"],"50":["???","???"]};
  const BIOME_POOL = {"0":"10,1,6,-1;13,1,6,3;16,1,0,2;19,1,0,-1;21,1,0,2;23,0.5,3,-1;29,0.5,3,-1;32,0.5,3,-1;43,0.5,11,3;46,0.5,6,11;48,0.5,6,3;52,0.5,0,-1;63,0.2,13,-1;69,0.5,11,3;132,0.02,0,-1;133,0.05,0,-1;161,1,0,-1;163,1,0,2;165,1,6,2;167,1,6,3;172,0.05,12,-1;173,0.2,17,-1;174,0.2,0,17;175,0.05,17,-1;187,1,11,2;191,1,11,-1;261,1,16,-1;263,1,0,-1;265,1,6,-1;266,1,6,-1;268,1,6,-1;270,0.5,10,11;273,0.5,11,-1;276,1,0,2;280,0.05,13,17;283,0.2,6,10;285,0.5,11,-1;290,0.05,6,4;293,0.5,0,-1;300,0.5,0,-1;396,1,0,2;399,1,0,-1;401,0.5,6,-1;415,0.5,6,2;420,0.5,11,-1;440,0.2,0,-1;446,0.02,0,-1;447,0.05,1,-1;504,1,0,-1;506,1,0,-1;509,1,16,-1;519,1,0,2;543,0.5,6,3;546,1,11,17;570,0.02,16,-1;572,0.5,0,-1;661,1,0,2;664,1,6,-1;734,1,0,-1;819,1,0,-1;821,0.2,2,-1;824,1,6,-1;831,1,0,-1;915,1,0,-1;921,0.5,12,-1;924,0.2,0,-1;926,0.5,17,-1","1":"16,0.5,0,2;21,0.5,0,2;25,0.5,12,-1;41,1,3,2;52,1,0,-1;56,0.5,1,-1;63,0.2,13,-1;83,0.05,0,2;84,0.5,0,2;108,0.2,0,-1;113,0.05,0,-1;132,0.02,0,-1;133,0.05,0,-1;143,0.05,0,-1;161,1,0,-1;206,0.05,0,-1;261,1,16,-1;263,1,0,-1;380,0.02,15,13;381,0.02,15,13;396,0.5,0,2;399,1,0,-1;403,0.2,12,-1;427,0.2,0,-1;519,0.5,0,2;661,0.5,0,2;734,1,0,-1;744,0.5,5,-1;819,1,0,-1;821,0.2,2,-1;827,0.5,16,-1;915,1,0,-1;921,0.5,12,-1;8128,0.2,1,-1","2":"1,0.2,11,3;58,0.2,9,-1;108,0.5,0,-1;187,1,11,2;191,0.5,11,-1;241,0.5,0,-1;266,1,6,-1;268,1,6,-1;273,0.5,11,-1;285,1,11,-1;387,0.2,11,-1;415,0.5,6,2;420,0.5,11,-1;438,0.2,5,-1;543,1,6,3;546,1,11,17;548,1,11,-1;590,0.5,11,3;640,0.02,11,1;714,0.2,2,15","3":"29,1,3,-1;32,1,3,-1;37,0.5,9,-1;43,1,11,3;46,1,6,11;48,0.5,6,3;123,0.05,6,2;127,0.2,6,-1;152,0.2,11,-1;167,1,6,3;203,0.2,0,13;243,0.02,12,-1;244,0.02,9,-1;290,0.5,6,4;292,0.05,6,7;335,0.5,0,-1;336,0.5,3,-1;352,0.2,0,-1;357,0.2,11,2;401,1,6,-1;531,0.2,0,-1;624,0.2,16,8;664,1,6,-1;753,1,11,-1;761,1,11,-1;919,1,6,-1","4":"19,1,0,-1;25,0.5,12,-1;132,0.05,0,-1;133,0.05,0,-1;228,1,16,9;235,0.2,0,-1;263,1,0,-1;351,0.2,0,-1;431,0.5,0,-1;504,1,0,-1;506,1,0,-1;676,0.5,0,-1;677,0.5,13,-1;835,1,12,-1;876,0.5,13,0;877,0.2,12,16;924,0.2,0,-1;926,0.5,17,-1;931,0.5,0,2;965,0.2,8,3","5":"12,1,6,2;15,1,6,3;23,0.5,3,-1;48,1,6,3;69,1,11,3;102,0.2,11,13;123,0.2,6,2;163,0.5,0,2;167,1,6,3;204,1,6,-1;214,0.2,6,1;216,0.5,0,-1;234,0.2,0,-1;252,0.2,11,-1;267,1,6,2;269,1,6,3;273,1,11,-1;285,1,11,-1;315,0.5,11,3;357,0.2,11,2;412,0.5,6,-1;414,0.5,6,2;415,1,6,2;511,0.5,11,-1;540,0.5,6,11;543,1,6,3;548,1,11,-1;585,1,0,11;588,0.2,6,-1;616,0.2,6,-1;632,0.05,6,8;650,0.2,11,-1;666,1,6,2;722,0.2,11,2;744,0.5,5,-1;798,0.02,11,8;825,0.5,6,13;917,1,6,-1;919,1,6,-1;931,0.2,0,2;944,1,3,0;948,0.2,4,11;1001,0.02,16,11;8901,0.05,4,0","6":"60,0.5,10,-1;72,1,10,3;79,1,10,13;90,0.5,10,-1;116,0.5,10,-1;118,0.5,10,-1;120,0.5,10,-1;129,0.5,10,-1;131,0.2,10,14;170,0.5,10,12;230,0.05,10,15;278,1,10,2;318,0.5,10,16;320,1,10,-1;393,0.2,10,-1;418,0.5,10,-1;456,1,10,-1;515,0.5,10,-1;564,0.05,10,5;686,1,16,13;728,0.2,10,-1;845,1,2,10;940,0.5,12,2;963,1,10,-1","7":"23,1,3,-1;54,0.5,10,-1;60,1,10,-1;158,0.2,10,-1;186,0.05,10,-1;194,1,10,4;258,0.2,10,-1;270,1,10,11;316,1,3,-1;339,0.5,10,4;422,1,10,-1;451,0.5,3,6;453,0.5,3,1;482,0.02,13,-1;535,1,10,-1;618,0.5,4,12;747,0.5,3,10;803,0.02,3,-1;4079,0.05,13,-1;4618,0.05,4,8;6705,0.05,8,15;8194,1,3,4","8":"90,1,10,-1;98,1,10,-1;120,1,10,-1;341,1,10,-1;412,0.5,6,-1;488,0.02,13,-1;557,1,6,5;564,0.05,10,5;647,0.02,10,1;688,1,5,10;692,0.5,10,-1;747,1,3,10;769,0.5,7,4;788,0.02,10,17;912,0.2,10,-1;960,1,10,-1;978,0.2,15,10","9":"7,0.2,10,-1;54,1,10,-1;79,0.5,10,13;118,1,10,-1;129,0.5,10,-1;134,0.05,10,-1;183,1,10,17;194,1,10,4;199,0.05,10,13;245,0.02,10,-1;270,1,10,11;283,1,6,10;481,0.02,13,-1;501,0.2,10,-1;580,1,10,2;656,0.2,10,-1;746,0.5,10,-1;751,0.5,10,6;816,0.2,10,-1;833,1,10,-1;973,0.2,2,1;2658,0.05,10,16","10":"72,0.5,10,3;90,0.5,10,-1;138,0.05,5,10;140,0.05,5,10;170,1,10,12;211,0.2,10,3;222,0.2,10,5;223,1,10,-1;224,0.2,10,-1;320,0.5,10,-1;349,0.2,10,-1;366,1,10,-1;369,0.05,10,5;370,0.5,10,-1;422,0.5,10,-1;458,0.2,10,2;550,1,10,-1;592,1,10,7;594,0.2,10,-1;602,0.2,12,-1;690,0.5,3,10;771,0.05,10,-1;781,0.2,7,11;793,0.02,5,3;846,1,10,-1;871,0.5,12,-1;883,0.05,10,14;976,1,10,13;977,0.5,10,-1;4222,0.05,7,-1;6211,0.05,16,3;6550,0.2,10,-1","11":"16,1,0,2;21,1,0,2;66,0.5,1,-1;74,0.5,5,4;111,1,4,5;177,0.5,13,2;198,0.2,16,2;218,0.5,9,-1;227,0.2,8,2;246,0.05,5,4;255,0.2,9,-1;276,1,0,2;304,1,8,5;325,0.2,13,-1;333,1,0,2;396,1,0,2;408,0.05,5,-1;410,0.05,5,8;443,0.05,15,4;519,1,0,2;524,1,5,-1;567,0.05,5,2;610,0.05,15,-1;627,0.5,0,2;629,0.5,16,2;641,0.02,2,-1;661,1,0,2;672,1,11,-1;701,0.2,1,2;821,0.5,2,-1;932,0.2,5,-1;955,0.5,13,-1;962,0.5,2,16;1003,0.02,16,4;1017,0.02,11,-1","12":"27,0.5,4,-1;50,1,4,-1;74,1,5,4;95,0.2,5,4;104,1,4,-1;111,1,4,5;207,0.2,4,2;231,1,4,-1;322,0.5,9,4;524,0.5,5,-1;529,1,4,-1;645,0.02,4,2;749,1,4,-1;850,0.5,9,6;878,0.5,8,-1;950,0.2,5,-1;951,0.5,11,-1;1012,0.2,11,7;1014,0.02,3,1","13":"41,1,3,2;46,1,6,11;74,0.5,5,4;95,0.2,5,4;213,0.05,6,5;216,1,0,-1;293,1,0,-1;296,0.5,1,-1;299,0.5,5,-1;480,0.02,13,-1;524,1,5,-1;527,1,13,2;597,0.2,11,8;659,1,0,-1;703,0.2,5,17;714,0.5,2,15;744,0.5,5,-1;767,0.5,6,10;932,0.2,5,-1;969,0.2,5,3","14":"27,1,4,-1;84,0.2,0,2;207,0.5,4,2;322,0.5,9,4;328,1,4,-1;331,1,11,-1;345,0.05,5,11;347,0.05,5,6;377,0.02,5,-1;443,0.05,15,4;449,0.5,4,-1;451,1,3,6;551,0.5,4,16;554,0.2,9,-1;556,0.5,11,-1;561,0.2,13,2;562,0.5,7,-1;694,1,12,0;787,0.02,11,17;795,0.02,6,1;843,1,4,-1;874,0.2,5,-1;946,1,11,7;953,1,6,-1;968,0.5,8,-1","15":"86,1,10,-1;131,0.2,10,14;144,0.02,14,2;199,0.5,10,13;215,0.5,16,14;220,1,14,4;225,0.2,14,2;238,0.5,14,13;361,1,14,-1;363,0.5,14,10;378,0.02,14,-1;582,1,14,-1;613,1,14,-1;615,0.2,14,-1;698,0.05,5,14;712,1,14,-1;739,1,1,-1;872,1,14,6;875,0.5,14,-1;974,0.5,14,-1","16":"39,0.5,0,17;77,0.5,9,-1;113,0.05,0,-1;128,0.2,0,-1;133,0.2,0,-1;165,1,6,2;179,0.5,12,-1;209,0.5,17,-1;241,0.2,0,-1;280,0.5,13,17;300,0.5,0,-1;313,0.2,6,-1;314,0.2,6,-1;315,1,11,3;327,0.2,0,-1;431,0.5,0,-1;492,0.02,11,-1;522,1,12,-1;546,1,11,17;572,1,0,-1;626,0.5,0,-1;648,0.02,0,13;669,1,17,-1;700,0.05,17,-1;741,0.5,9,2;742,1,6,17;829,1,11,-1;831,1,0,-1;840,0.2,11,15;905,0.02,17,2;906,0.2,11,-1;928,0.5,11,0","17":"25,1,12,-1;81,0.5,12,8;100,1,12,-1;125,0.5,12,-1;135,0.05,12,-1;145,0.02,12,2;179,0.2,12,-1;309,1,12,-1;311,0.5,12,-1;312,0.5,12,-1;403,1,12,-1;417,0.5,12,-1;479,0.2,12,7;587,0.5,12,2;642,0.02,12,2;702,1,12,17;736,1,6,-1;777,0.5,12,8;796,0.02,12,-1;807,0.02,12,-1;894,0.02,12,-1;921,1,12,-1;938,1,12,-1;6100,0.05,12,11","18":"4,0.2,9,-1;37,1,9,-1;58,1,9,-1;77,1,9,-1;126,0.5,9,-1;136,0.05,9,-1;146,0.02,9,2;155,0.2,9,-1;218,1,9,-1;261,1,16,-1;307,0.5,1,13;322,1,9,4;324,0.5,9,-1;325,1,13,-1;333,1,0,2;390,0.2,9,-1;485,0.02,9,8;498,0.2,9,-1;513,0.5,9,-1;631,0.5,9,-1;636,0.05,6,9;653,0.2,9,-1;721,0.02,9,10;725,0.2,9,-1;757,0.5,3,9;776,0.5,9,15;813,0.2,9,-1;837,1,5,-1;935,0.2,9,-1;1004,0.02,16,9;2050,0.5,4,8;6058,0.05,9,5","19":"92,1,7,3;104,0.5,4,-1;200,0.2,7,-1;353,1,7,-1;355,1,7,-1;425,1,7,2;442,0.05,7,16;562,0.5,7,-1;607,1,7,9;708,1,7,11;710,1,7,11;778,0.2,7,17;802,0.02,1,7;854,0.5,7,-1;897,0.02,7,-1;909,0.2,9,-1;937,0.2,9,7;971,1,7,-1","20":"56,1,1,-1;106,0.2,1,-1;107,0.2,1,-1;237,0.05,1,-1;296,1,1,-1;307,1,1,13;448,0.2,1,8;453,0.5,3,1;475,0.05,13,1;538,0.2,1,-1;539,0.2,1,-1;559,0.5,16,1;619,0.5,1,-1;639,0.02,5,1;674,0.2,1,-1;759,1,0,1;852,1,1,-1;891,0.02,1,-1;4083,0.05,1,-1;4145,0.02,1,2","21":"66,1,1,-1;81,0.5,12,8;100,1,12,-1;137,0.2,0,-1;239,0.5,12,-1;240,0.5,9,-1;374,0.05,8,13;436,1,8,13;532,1,1,-1;599,1,8,-1;649,0.02,6,8;707,0.5,8,17;801,0.02,8,17","22":"63,0.5,13,-1;96,1,13,-1;122,0.2,13,17;177,1,13,2;196,0.05,13,-1;201,1,13,-1;202,0.2,13,-1;325,1,13,-1;343,1,4,13;379,0.02,8,-1;561,0.5,13,2;566,0.05,5,2;574,0.2,13,-1;605,1,13,-1;874,0.2,5,-1;957,0.5,17,8;1016,0.02,3,17;4562,0.05,4,7","23":"142,0.05,5,2;147,0.2,15,-1;246,1,5,4;329,1,4,15;333,0.5,0,2;371,1,15,-1;443,1,15,4;610,1,15,-1;621,0.05,15,-1;633,0.5,16,15;696,0.05,5,15;704,1,15,-1;706,1,15,-1;780,0.5,0,15;782,1,15,-1;880,0.05,12,15;882,0.05,10,15;885,0.2,15,7;895,0.02,15,-1;967,0.5,15,0;996,0.2,15,14","24":"41,1,3,2;46,1,6,11;92,0.5,7,3;197,0.05,16,-1;200,1,7,-1;206,0.5,0,-1;228,0.5,16,9;293,0.5,0,-1;302,1,16,7;303,0.5,8,17;359,0.2,16,-1;442,0.2,7,16;478,0.2,14,7;491,0.02,16,-1;527,1,13,2;570,0.2,16,-1;633,0.05,16,15;859,1,16,17;885,0.05,15,7;4146,0.02,16,2","25":"120,0.2,10,-1;137,0.05,0,-1;173,1,17,-1;337,1,5,13;338,1,5,13;343,0.5,4,13;374,0.05,8,13;436,1,8,13;517,1,13,-1;561,0.2,13,2;577,0.2,13,-1;605,0.5,13,-1;774,1,5,2;789,0.02,13,-1;797,0.02,8,2","26":"50,1,4,-1;66,1,1,-1;81,0.5,12,8;88,1,3,-1;95,0.2,5,4;109,0.5,3,-1;111,0.5,4,5;132,0.05,0,-1;231,1,4,-1;236,0.2,1,-1;296,1,1,-1;299,1,5,-1;529,0.5,4,-1;532,1,1,-1;559,0.5,16,1;638,0.02,8,1;805,0.02,5,8;884,0.05,8,15;2074,0.5,5,12;4052,0.2,8,-1","27":"102,0.5,11,13;114,0.5,11,-1;115,0.05,0,-1;123,0.2,6,2;167,1,6,3;190,1,0,-1;193,0.2,6,2;285,1,11,-1;287,0.2,0,-1;336,0.2,3,-1;357,0.5,11,2;415,0.5,6,2;416,1,6,2;420,1,11,-1;441,0.05,0,2;455,0.2,11,-1;495,0.2,11,-1;509,1,16,-1;511,0.5,11,-1;513,0.5,9,-1;515,0.5,10,-1;522,1,12,-1;540,1,6,11;590,1,11,3;595,0.5,6,12;667,0.5,9,0;674,0.5,1,-1;731,1,0,2;753,0.5,11,-1;765,0.2,0,13;766,0.2,1,-1;775,0.5,0,-1;786,0.02,13,17;794,0.02,6,1;810,0.2,11,-1;870,0.5,1,-1;893,0.02,16,11;900,0.05,6,5;1015,0.02,3,13;4077,0.2,13,-1","28":"35,0.5,17,-1;39,1,0,17;176,0.5,17,2;183,1,10,17;280,0.5,13,17;303,1,8,17;531,0.2,0,-1;653,0.2,9,-1;682,1,17,-1;684,1,17,-1;703,0.5,5,17;719,0.02,5,17;742,1,6,17;755,1,11,17;764,0.5,17,-1;856,0.5,13,-1;859,0.2,16,17;868,1,17,-1;2670,0.02,17,-1","29":"92,1,7,3;104,0.5,4,-1;177,1,13,2;343,0.5,4,13;355,1,7,-1;433,0.5,13,-1;451,0.5,3,6;562,1,7,-1;607,0.5,7,9;622,1,4,7;679,1,8,7;720,0.02,13,7;785,0.02,12,17;999,0.2,7,-1","30":"19,1,0,-1;88,1,3,-1;96,1,13,-1;109,1,3,-1;198,1,16,2;215,0.2,16,14;228,0.5,16,9;353,1,7,-1;413,0.5,6,11;431,1,0,-1;434,0.5,3,16;559,1,16,1;568,1,3,-1;574,0.2,13,-1;624,0.2,16,8;674,0.5,1,-1;799,0.02,16,15;848,0.2,12,3;931,0.2,0,2;942,0.5,16,-1;965,0.2,8,3;2019,0.5,16,0;4263,0.5,16,0","31":"161,1,0,-1;215,1,16,14;216,0.5,0,-1;220,1,14,4;225,0.2,14,2;234,0.5,0,-1;362,1,14,-1;459,1,11,14;478,1,14,7;613,1,14,-1;615,0.2,14,-1;672,0.5,11,-1;713,0.2,14,-1;872,1,14,6;875,0.5,14,-1;881,0.05,12,14;896,0.02,14,-1;1002,0.02,16,14;2027,0.2,14,8;2037,0.2,14,-1;4122,0.05,14,13;4144,0.02,13,2;4554,0.2,14,-1;6215,0.05,1,3;6570,0.05,0,7;6713,0.05,14,5","40":"741,1,9,2;779,0.5,10,13;806,0.02,9,7;2019,1,16,0;2026,0.5,12,13;2027,1,14,8;2037,1,14,-1;2050,1,4,8;2052,1,16,-1;2074,1,5,12;2088,1,3,16;2103,0.5,11,15;2105,0.5,9,7","41":"81,0.5,12,8;88,1,3,-1;100,1,12,-1;132,0.2,0,-1;137,0.2,0,-1;436,1,8,13;479,0.2,12,7;517,1,13,-1;577,0.5,13,-1;599,1,8,-1;707,0.5,8,17;772,0.02,0,-1","50":"984,1,4,1;985,1,17,13;986,1,11,16;987,1,7,17;988,1,6,1;989,1,12,4;990,1,4,8;991,1,14,10;992,1,1,12;993,1,16,2;994,1,9,3;995,1,5,12;1005,0.5,15,16;1006,0.5,17,1;1009,0.2,10,15;1010,0.2,11,13;1020,0.2,9,15;1021,0.2,12,15;1022,0.2,5,13;1023,0.2,8,13"};

  // ---------------- batalha dupla ----------------
  const SPREAD_ENEMY = [6, 8], SPREAD_ALL = [2, 4];
  // Escolhe golpe + alvo para o Pokémon da posição fi, focando o inimigo que dá pra derrubar e evitando acertar o parceiro.
  // anota o turno em que o primeiro Pokémon nosso caiu nesta tentativa; diz se este é o turno de mudar a jogada
  function doublesPlan(fi) {
    const plan = doublesPlanCore(fi);
    try {
      const a = searchPick("cmd" + fi, plan, () => commandAlts(fi));
      if (a && a.type === "switch") { ctx.planned = ctx.planned || {}; ctx.planned.swTo = a.target; }
      return a;
    } catch (err) { console.warn(err); }
    return plan;
  }
  function doublesPlanCore(fi) {
    if (!sceneOK() || !SCENE.currentBattle?.double) return null;
    const me = SCENE.getPlayerField()[fi];
    const ally = SCENE.getPlayerField()[1 - fi];
    const enemies = SCENE.getEnemyField().filter(x => x && !x.isFainted());
    if (!me || !enemies.length) return null;
    const turn = SCENE.currentBattle?.turn ?? 0;
    if (ctx.dTurn !== turn || fi === 0) { ctx.dTurn = turn; if (fi === 0) ctx.planned = {}; }
    ctx.planned = ctx.planned || {};
    const usable = me.getMoveset().map((pm, i) => ({ pm, i, mv: pm?.getMove() })).filter(x => {
      try { return x.pm && x.pm.isUsable(me, false, true)[0]; } catch { return !!x.pm; }
    });
    // quem vai estar em cada posição quando o golpe acertar (treinador pode trocar antes)
    const who = {};
    for (const e of enemies) { const pr = predictSwitch(e); who[e.getBattlerIndex?.()] = pr || e; if (pr && fi === 0) log(`Prevejo troca: ${e.name} -> ${pr.name}.`); }
    const W = e => who[e.getBattlerIndex?.()] || e;
    const left = e => Math.max(0, W(e).hp - (ctx.planned[e.getBattlerIndex?.()] || 0));
    const danger = e => { try { return threatOf(e, me) + (ally && !ally.isFainted() ? threatOf(e, ally) : 0); } catch { return 0; } };
    // cura quando está machucado e os dois inimigos juntos não batem mais do que a cura
    try {
      const inc = enemies.reduce((a, e) => a + (threatOf(e, me) || 0), 0);
      const hx = healPick(me, usable, inc, true, 99);
      if (hx && me.hp / me.getMaxHp() < 0.4) { log(`  T(dupla): ${me.name} usa ${hx.mv.name} pra se curar.`); return { type: "move", slot: hx.i, target: -1 }; }
    } catch {}
    // v0.24.6: inimigo recarregando (Eternabeam/Hyper Beam) não bate neste turno
    const threats = enemies.map(e => { if (recharging(e)) return 0; try { return withTera(e, () => threatOf(e, me)) || 0; } catch { return 0; } });
    const maxIn = Math.max(0, ...threats), sumIn = threats.reduce((a, b) => a + b, 0);
    // v0.23: inimigo buffado em luta dupla também leva Haze/Clear Smog/Topsy-Turvy (antes só em luta simples)
    try {
      let bestBr = null;
      enemies.forEach((e, k) => {
        let bd = 0; for (const x of usable) if (x.mv && x.mv.category !== 2) bd = Math.max(bd, simDamage(e, me, x.mv) || 0);
        const tKill = bd > 0 ? Math.ceil(e.hp / bd) : 99, tDie = threats[k] > 0 ? Math.ceil(me.hp / Math.max(1, sumIn)) : 99;
        const br = boostReact(me, e, usable, { tDie, tKill, faster: outspeeds(me, e) });
        if (br && (!bestBr || br.v > bestBr.v)) bestBr = { ...br, e };
      });
      if (bestBr) {
        if (ctx.brTurn !== `${turn}:${me.id}`) { ctx.brTurn = `${turn}:${me.id}`; log(`  T(dupla): ${bestBr.why}`); }
        return { type: "move", slot: bestBr.i, target: bestBr.k === "haze" ? -1 : (bestBr.e.getBattlerIndex?.() ?? -1) };
      }
    } catch (err) { console.warn(err); }
    const pid = me.id;
    ctx.protTurn = ctx.protTurn || {};
    // Fake Out no 1º turno no inimigo mais perigoso (o parceiro bate de graça); não repete no mesmo alvo
    {
      const fo = usable.find(x => x.mv?.id === MV.FAKE_OUT);
      if (fo && firstTurnOf(me)) {
        const tgt = enemies.filter(e => fakeOutOk(me, e, fo) && !(ctx.planned.fo || []).includes(e.getBattlerIndex?.()))
          .sort((a, b) => danger(b) - danger(a))[0];
        if (tgt) {
          ctx.planned.fo = [...(ctx.planned.fo || []), tgt.getBattlerIndex?.()];
          log(`  T(dupla): ${me.name} usa ${fo.mv.name} em ${tgt.name} (não age neste turno).`);
          return { type: "move", slot: fo.i, target: tgt.getBattlerIndex?.() ?? -1 };
        }
      }
    }
    // Protect/Detect: vai cair neste turno e não protegeu no turno passado (2 seguidos quase sempre falha)
    {
      const pr = usable.find(x => PROTECT_IDS.has(x.mv?.id));
      const allyUp = ally && !ally.isFainted();
      const canKoFirst = enemies.some((e, k) => threats[k] >= me.hp * 0.8 && outspeeds(me, e) && usable.some(x => x.mv && x.mv.category !== 2 && (simDamage(W(e), me, x.mv) || 0) >= W(e).hp));
      if (pr && allyUp && (maxIn >= me.hp || sumIn * 0.7 >= me.hp) && !canKoFirst && ctx.protTurn[pid] !== turn - 1 && !recharging(me)) {
        ctx.protTurn[pid] = turn;
        log(`  T(dupla): ${me.name} usa ${pr.mv.name} (cairia neste turno; o parceiro ataca).`);
        return { type: "move", slot: pr.i, target: -1 };
      }
    }
    let best = null;
    for (const x of usable) {
      const mv = x.mv;
      if (!mv || mv.category === 2 || /\(N\)\s*$/.test(mv.name || "")) continue;
      const acc = mv.accuracy > 0 ? mv.accuracy / 100 : 1;
      const t = MOVES[mvName(mv)];
      const pen = t && mv.power > 0 ? Math.min(1, t[0] / mv.power) : 1;
      const tgtMode = mv.moveTarget;
      if (SPREAD_ENEMY.includes(tgtMode) || SPREAD_ALL.includes(tgtMode)) {
        let sc = 0;
        for (const e of enemies) {
          const d = withTera(W(e), () => simDamage(W(e), me, mv) || 0) * 0.75, l = left(e);
          sc += Math.min(d, l) + (d >= l && l > 0 ? l * 0.5 + danger(e) * 0.3 : 0);
        }
        if (SPREAD_ALL.includes(tgtMode) && ally && !ally.isFainted()) {
          const d = (simDamage(ally, me, mv) || 0) * 0.75;
          sc -= d >= ally.hp ? 1e6 : d * 1.5;               // nunca derruba o parceiro
        }
        sc *= acc * pen;
        if (!best || sc > best.sc) best = { sc, slot: x.i, target: -1, name: mv.name, tname: "todos" };
      } else {
        for (const e of enemies) {
          const l = left(e);
          if (l <= 0) continue;                             // o parceiro já derruba esse
          const d = withTera(W(e), () => simDamage(W(e), me, mv) || 0);
          const dl = (() => { try { return !!mv.hasAttr && mv.hasAttr("DelayedAttackAttr"); } catch { return false; } })();
          let sc = (Math.min(d, l) + (d >= l && !dl ? l * 0.5 + danger(e) * 0.5 : 0)) * acc * pen * fxMult(me, e, mv, d, d >= l && !dl);
          if (e.isBoss?.()) sc *= 1.1;
          if (!outspeeds(me, e)) sc *= 1.15;                      // derrubar antes quem age primeiro evita levar o golpe
          if (!best || sc > best.sc) best = { sc, slot: x.i, target: e.getBattlerIndex?.() ?? -1, name: mv.name, tname: W(e).name, dmg: d * acc, e };
        }
      }
    }
    // seguro (ninguém derruba ninguém agora): buff ou status no inimigo mais perigoso
    const finalP2 = enemies.some(e => eternaPhase(e) === 2);
    if (best && !finalP2) {
      const tDieD = sumIn > 0 ? Math.ceil(me.hp / sumIn) : 99;
      const koNow = enemies.some(e => (best.e === e && best.dmg >= left(e)));
      const foe = enemies.slice().sort((a, b) => danger(b) - danger(a))[0];
      if (foe && !koNow && tDieD >= 2) {
        const boss = !!foe.isBoss?.();
        const st = statusMovePick(me, foe, usable, { faster: outspeeds(me, foe), tKill: 3, boss });
        if (st) { log(`  T(dupla): ${me.name} usa ${st.mv.name} em ${foe.name} (${st.kind}).`); return { type: "move", slot: st.i, target: foe.getBattlerIndex?.() ?? -1 }; }
        if (tDieD >= 3) {
          let bs = null;
          for (const x of usable) {
            if (x.mv?.category !== 2) continue;
            const v = setupValue(me, foe, x.mv, me.getMoveset().map(pm => pm?.getMove()).filter(Boolean), boss);
            if (v >= 1.2 && (!bs || v > bs.v)) bs = { ...x, v };
          }
          if (bs) { log(`  T(dupla): ${me.name} usa ${bs.mv.name} (buff, situação segura).`); return { type: "move", slot: bs.i, target: -1 }; }
        }
      }
    }
    // v0.24.6 (log 15): fase 2 do chefe final é 2 nossos contra 1 E-Max Eternatus, e o bot nunca trocava em dupla.
    // Se quem está em campo cai com um golpe e tem alguém no banco que aguenta 2+ golpes e bate quase igual,
    // troca: o que estava em campo volta depois com a vida guardada. Máximo 3 trocas por tentativa.
    // v0.24.13 (pesquisa: guias da comunidade pro Eternamax): Leech Seed tira 1/8 da vida por turno e cura o parceiro;
    // contra 1.300+ de vida é dano garantido. Toxic não pega (Eternatus é Veneno). Só se não cair neste turno.
    if (best && finalP2 && enemies.length === 1 && threats[0] < me.hp) {
      const e = enemies[0];
      const seed = usable.find(x => x.mv && x.mv.category === 2 && (STATUS_MOVES.seed || []).includes(mvName(x.mv)));
      let seeded = false; try { seeded = !!(e.getTag && e.getTag("SEEDED")); } catch {}
      if (seed && !seeded && !isType(e, T.GRASS) && !ctx.planned.seed) {
        ctx.planned.seed = true;
        log(`  T(dupla): ${me.name} usa ${seed.mv.name} em ${e.name} (1/8 da vida por turno).`);
        return { type: "move", slot: seed.i, target: e.getBattlerIndex?.() ?? -1 };
      }
    }
    if (best && finalP2 && enemies.length === 1) {
      try {
        const e = enemies[0];
        const wv = SCENE.currentBattle?.waveIndex || 0, swKey = wv + ":" + (S.retry && S.retry.w === wv ? S.retry.n : 0);
        ctx.p2SwN = ctx.p2SwN || {};
        const myDmg = best.dmg || 0;
        if (threats[0] >= me.hp && (ctx.p2SwN[swKey] || 0) < 3 && !recharging(me)) {
          const party = SCENE.getPlayerParty();
          let cand = null;
          party.forEach((p, i) => {
            if (i < 2 || !p || p.isFainted() || i === ctx.planned.swTo) return;
            const v = bossLifeValue(p, e);
            if (v.life >= 2 && v.d >= myDmg * 0.8 && (!cand || v.v > cand.v.v)) cand = { i, p, v };
          });
          if (cand) {
            ctx.p2SwN[swKey] = (ctx.p2SwN[swKey] || 0) + 1;
            ctx.planned.swTo = cand.i;
            log(`  T(dupla): ${me.name} cairia com um golpe de ${e.name}; trocando por ${cand.p.name}, que aguenta ${cand.v.life.toFixed(1)} golpes.`);
            return { type: "switch", target: cand.i };
          }
        }
      } catch (err) { console.warn(err); }
    }
    if (!best) return null;
    if (best.e && best.target >= 0) ctx.planned[best.target] = (ctx.planned[best.target] || 0) + best.dmg;
    else for (const e of enemies) ctx.planned[e.getBattlerIndex?.()] = (ctx.planned[e.getBattlerIndex?.()] || 0) + (simDamage(e, me, me.getMoveset()[best.slot].getMove()) || 0) * 0.75;
    try { log(`  T(dupla): ${me.name} usa ${best.name} em ${best.tname}`); } catch {}
    return { type: "move", slot: best.slot, target: best.target };
  }

  // ---------------- eventos misteriosos ----------------
  // Preferência de opção (0 = primeira) por tipo de evento, priorizando o que ajuda a vencer sem risco.
  const ME_PREFS = {
    0: [0],          // Mysterious Challengers: batalha padrão
    1: [1],          // Mysterious Chest: sair (armadilha pode derrubar)
    2: [1],          // Dark Deal: recusar (troca um Pokémon seu)
    3: [1, 2],       // Fight or Flight: roubar o item, senão sair
    4: [1],          // Slumbering Snorlax: esperar = cura o time
    5: [3],          // Training Session: sair
    6: [1, 2, 3, 0], // Department Store: vitaminas
    7: [1, 2],       // Shady Vitamin Dealer: a cara (sem efeito colateral), senão sair
    8: [0, 1, 2],    // Field Trip
    9: [1],          // Safari Zone: sair
    10: [0, 1, 2],   // Lost at Sea: um Pokémon ajuda
    11: [2, 1],      // Fiery Fallout: Pokémon resistente a fogo, senão se proteger
    12: [0],         // The Strong Stuff: aproximar (a batalha contra o Shuckle é muito difícil)
    13: [1],         // Pokémon Salesman: recusar
    14: [1, 2],      // An Offer You Can't Refuse: extorquir, senão sair (aceitar = perde o mais forte)
    15: [0, 1, 2],   // Delibird-y: dar dinheiro
    16: [1, 0],      // Absolute Avarice: conversar
    17: [1],         // A Trainer's Test: recusar = cura o time + ovo
    18: [1],         // Trash to Treasure: cavar (itens fortes)
    19: [1, 2],      // Berries Abound: correr, senão sair
    20: [1],         // Clowning Around: ficar quieto
    21: [0, 1, 2],   // Part-Timer
    22: [1, 2, 0],   // Dancing Lessons: aprender a dança
    23: [0],         // Weird Dream
    24: [1],         // Winstrate: recusar = cura o time + Rarer Candy
    25: [1, 2, 0],   // Teleporting Hijinks: Aço/Elétrico grátis; senão inspecionar (pagar só em último caso)
    26: [1, 2, 0],   // Bug-Type Superfan
    27: [1],         // Fun and Games: sair
    28: [2, 1, 0],   // Uncommon Breed: fazer amizade
    29: [3],         // GTS: sair (troca pode levar o alvo)
    30: [0],         // Expert Breeder
  };
  async function sceneMysteryEncounter() {
    const h = SCENE.ui.getHandler();
    const opts = h?.encounterOptions;
    if (!Array.isArray(opts) || !opts.length || typeof h.setCursor !== "function") return false;
    const me = SCENE.currentBattle?.mysteryEncounter;
    const type = me?.encounterType;
    const wvNow = SCENE.currentBattle?.waveIndex || 0;
    const failed = i => ctx.meFailWave === wvNow && ctx.meFail?.has(i);
    const ok = i => i < opts.length && (h.optionsMeetsReqs ? !!h.optionsMeetsReqs[i] : true) && !failed(i);
    let prefs = ME_PREFS[type] || [];
    // Berries Abound: a corrida só dá certo se o nosso mais rápido for >= 1,1x a velocidade do chefe;
    // se perder, o chefe ganha +1 em tudo e luta (log 9: Mismagius assim derrubou 4). Perdendo, sai.
    if (type === 19) {
      try {
        const f = me.misc?.fastestPokemon, es = me.misc?.enemySpeed;
        const ratio = f && es ? f.getStat(5) / (es * 1.1) : 0;
        prefs = ratio >= 1.02 ? [1, 2] : [2];
        if (ctx.meLogged !== type + ":" + (SCENE.currentBattle?.waveIndex || 0)) log(`Berries Abound: nossa velocidade x chefe = ${ratio.toFixed(2)} (precisa >= 1); ${ratio >= 1.02 ? "vou correr" : "vou sair"}.`);
      } catch (e) { prefs = [2]; }
    }
    let pick = prefs.find(ok);
    if (pick === undefined) { for (let i = opts.length - 1; i >= 0; i--) if (ok(i)) { pick = i; break; } }
    if (pick === undefined) { pick = opts.length - 1; while (pick > 0 && failed(pick)) pick--; }
    if (failed(pick) || ctx.mePickLog !== wvNow + ":" + pick) {
      if (ctx.mePickLog && ctx.mePickLog.startsWith(wvNow + ":")) log(`Evento misterioso: a opção anterior não funcionou; agora opção ${pick + 1}.`);
      ctx.mePickLog = wvNow + ":" + pick;
    }
    ctx.mePick = pick;
    if (ctx.meLogged !== type + ":" + (SCENE.currentBattle?.waveIndex || 0)) {
      ctx.meLogged = type + ":" + (SCENE.currentBattle?.waveIndex || 0);
      log(`Evento misterioso (tipo ${type}): escolhendo a opção ${pick + 1} de ${opts.length}.`);
    }
    await sleep(1300);                 // a tela bloqueia os botões ~1s
    h.setCursor(pick);
    await sleep(200);
    await press("ACTION");
    return true;
  }

  // ---------------- loja ----------------
  const HEAL_IDS = /POTION|FULL_RESTORE|REVIVE|SACRED_ASH|FULL_HEAL|ELIXIR|ETHER/;
  const AVOID_IDS = /^TM_|DNA_SPLICERS|LURE/;
  // Prioridades tiradas de guias/tier lists da comunidade (ex.: Amulet Coin, Leftovers, King's Rock no topo;
  // Lures, Tera, DNA Splicers no fundo). Somado à raridade do item.
  const ITEM_BONUS = {
    AMULET_COIN: 40, LEFTOVERS: 40, SHELL_BELL: 35, KINGS_ROCK: 35, FOCUS_BAND: 30, WIDE_LENS: 25, MULTI_LENS: 30,
    MINI_BLACK_HOLE: 30, BERRY_POUCH: 30, HEALING_CHARM: 25, REVIVER_SEED: 25, QUICK_CLAW: 20, SCOPE_LENS: 15,
    EXP_SHARE: 35, EXP_CHARM: 30, SUPER_EXP_CHARM: 35, GOLDEN_EXP_CHARM: 35, LUCKY_EGG: 30, GOLDEN_EGG: 35,
    RARE_CANDY: 22, RARER_CANDY: 35, EVOLUTION_ITEM: 30, RARE_EVOLUTION_ITEM: 30, MEGA_BRACELET: 35,
    ATTACK_TYPE_BOOSTER: 30, BASE_STAT_BOOSTER: 32, SPECIES_STAT_BOOSTER: 15, EVIOLITE: 10,
    SOOTHE_BELL: 5, CATCHING_CHARM: 20, SHINY_CHARM: 20, ABILITY_CHARM: 10, GOLDEN_PUNCH: 25, SOUL_DEW: 25,
    VOUCHER_PREMIUM: 40, VOUCHER_PLUS: 35, VOUCHER: 30, MASTER_BALL: 40, ROGUE_BALL: 15,
    NUGGET: 5, BIG_NUGGET: 8, RELIC_GOLD: 10, DIRE_HIT: -5, TEMP_STAT_STAGE_BOOSTER: -10, PP_UP: 0, PP_MAX: 5, MAP: 10, EXP_BALANCE: 15,
    TOXIC_ORB: -50, FLAME_ORB: -50, IV_SCANNER: -10, CANDY_JAR: -10, BATON: -20,
    TERA_ORB: 35, TERA_SHARD: 0, SUPER_REPEL: -10, MAX_REPEL: -10, LOCK_CAPSULE: 10, FORM_CHANGE_ITEM: 25, RARE_FORM_CHANGE_ITEM: 25, DYNAMAX_BAND: 30,
  };
  // Lutas fixas do modo Clássico (código do jogo: ClassicFixedBossWaves) + chefe a cada 10 ondas + chefe final na 200.
  const KEY_WAVES = new Set([5, 8, 25, 35, 55, 62, 64, 66, 95, 112, 114, 115, 145, 164, 165, 182, 184, 186, 188, 190, 195, 200]);
  const isKeyWave = w => CONFIG.modoDeJogo === "classico" && (KEY_WAVES.has(w) || w % 10 === 0);
  // Quanto cada poção cura (pontos fixos, % da vida): Potion 20/10%, Super 50/25%, Hyper 200/50%, Max/Full Restore 100%
  const POTION_SPEC = { POTION: [20, 0.1], SUPER_POTION: [50, 0.25], HYPER_POTION: [200, 0.5], MAX_POTION: [0, 1], FULL_RESTORE: [0, 1] };
  // Fração da vida que a poção devolve pro Pokémon que mais precisa (0 = ninguém precisa / cura quase nada)
  function potionGain(id, party) {
    const sp = POTION_SPEC[id]; if (!sp) return null;
    let best = 0;
    for (const p of party) {
      if (!p || p.isFainted()) continue;
      const max = p.getMaxHp(), miss = max - p.hp;
      if (miss <= 0) continue;
      best = Math.max(best, Math.min(miss, Math.max(sp[0], sp[1] * max)) / max);
    }
    return best;
  }
  // limite de nível da onda 200 (mesma conta do jogo, getMaxExpLevel): passar dele fortalece o Dynamax Cannon
  const FINAL_CAP = () => { if (CONFIG.modoDeJogo !== "classico") return 99999; const d = 200, base = (1 + d / 2 + Math.pow(d / 25, 2)) * 1.2; return Math.ceil(base / 2) * 2 + 2; };
  const freeHealNext = w => CONFIG.modoDeJogo === "classico" && w > 0 && w % 10 === 0 && w < 200;
  // preço do Revive na loja desta onda (a loja aparece junto com as recompensas); sem loja, estima pela onda
  function shopReviveCost() {
    try {
      const h = SCENE.ui.getHandler();
      for (const row of (h?.shopOptionsRows || [])) for (const o of row) if (typeId(o.modifierTypeOption?.type) === "REVIVE") return o.modifierTypeOption.cost || 0;
    } catch {}
    return Math.max(500, (SCENE.currentBattle?.waveIndex || 0) * 20);
  }
  function shopOrder() {
    try {
      const h = SCENE.ui.getHandler();
      const opts = (h && h.options) || [];
      if (!opts.length) return null;
      const party = SCENE.getPlayerParty();
      const hurt = party.some(p => !p.isFainted() && p.hp < p.getMaxHp() * 0.5);
      const fainted = party.some(p => p.isFainted());
      const wave = SCENE.currentBattle?.waveIndex || 0;
      const balls = Object.values(SCENE.pokeballCounts || {}).reduce((a, b) => a + (b || 0), 0);
      const scored = opts.map((o, i) => {
        const t = o.modifierTypeOption?.type;
        const id = String(t?.id || "");
        let sc = (t?.tier ?? 0) * 8 + (o.modifierTypeOption?.upgradeCount || 0) * 3;
        const key = Object.keys(ITEM_BONUS).find(k => id === k || id.startsWith(k));
        if (key) sc += ITEM_BONUS[key];
        // v0.22.5 (log 15/12, ondas 139 e 157): Tera Shard escolhido sem ninguém pra usar; agora só vale se alguém aproveita
        if (/TERA_SHARD/.test(id) && typeof t?.teraType === "number") {
          const use = party.some(p => { try { return !p.isFainted() && p.getTeraType() !== t.teraType && p.getMoveset().some(pm => { const mv = pm?.getMove(); return mv && mv.type === t.teraType && mv.category !== 2; }); } catch { return false; } });
          if (!use) sc -= 40;
        }
        const nextKey = isKeyWave(wave + 1);
        // v0.24.7 (código do jogo, select-biome-phase): depois de toda onda terminada em 0 o time inteiro é curado de graça,
        // desmaiados inclusive. Cura/revive escolhido nessa recompensa é desperdício.
        if (freeHealNext(wave) && (/REVIVE|SACRED_ASH/.test(id) || POTION_SPEC[id] || HEAL_IDS.test(id))) { sc -= 60; return { i, sc, id, type: t }; }
        // v0.24.7 (log 16: chegou nas lutas 114/115 com ₽1,8-2 mil e 4-5 desmaiados): sem dinheiro pra 3 revives, ouro vale mais
        if (/^(NUGGET|BIG_NUGGET|RELIC_GOLD)$/.test(id) && (SCENE.money || 0) < shopReviveCost() * 3) sc += id === "NUGGET" ? 20 : id === "BIG_NUGGET" ? 30 : 40;
        // v0.22.4: Revive é usado na hora, não fica guardado; sem ninguém desmaiado não serve pra nada
        if (/REVIVE|SACRED_ASH/.test(id)) sc += fainted ? 50 : -60;
        else if (POTION_SPEC[id]) {
          // vale pelo quanto cura de verdade: Potion (20 PV) no nível 80 quase não faz nada
          const g = potionGain(id, party);
          sc += g >= 0.15 ? (nextKey ? 60 : 45) * Math.min(1, g / 0.4) : -15;
        }
        else if (HEAL_IDS.test(id)) sc += hurt ? (nextKey ? 55 : 40) : -15;
        // reta final (Elite 4, Campeão, Rival 6, chefe final): itens X e Dire Hit valem muito
        if (wave >= 178 && /TEMP_STAT_STAGE_BOOSTER|DIRE_HIT/.test(id)) sc += 35;
        // lutas fixas (rival, líderes, Elite 4, campeão): item X/Dire Hit duram algumas ondas, então pega 1-3 ondas antes
        else if (wave >= 40 && [1, 2, 3].some(k => KEY_WAVES.has(wave + k)) && /TEMP_STAT_STAGE_BOOSTER|DIRE_HIT/.test(id)) sc += 25;
        // itens primeiro: bola só quando acabou (0-1 no estoque); com estoque, quase sempre perde pros itens
        if (/_BALL$/.test(id) && id !== "MASTER_BALL") sc += (CONFIG.capturarNovos && balls <= 1) ? 5 : -20;
        // v0.21 (log 14/12: Fezandipiti chegou no nível 162 atacando com Beat Up): TM que melhora o golpe de um titular vale
        let tmOk = false;
        if (/^TM_/.test(id) && typeof t?.moveId === "number") {
          const tp = tmPlan(t.moveId);
          if (tp && tp.g >= 0.12) { tmOk = true; sc += 20 + Math.min(35, Math.round(tp.g * 100)); }
        }
        if (AVOID_IDS.test(id) && !tmOk) sc -= 40;
        // foco em vencer: voucher não ajuda a run
        if (CONFIG.focoEmVencer && /^VOUCHER|CANDY_JAR|SHINY_CHARM|CATCHING_CHARM|SOOTHE_BELL/.test(id)) sc -= /^VOUCHER/.test(id) ? 45 : /SOOTHE_BELL/.test(id) ? 25 : 15;   // v0.24.1: Soothe Bell só dá amizade (log 13: pegou 7 vezes)
        // começo da run: XP vale ouro (log 9: Exp Share só na onda 42 → time 3 níveis abaixo no líder da 50)
        if (wave < 60 && /^(EXP_SHARE|EXP_CHARM|SUPER_EXP_CHARM|LUCKY_EGG|GOLDEN_EGG|RARE_CANDY|RARER_CANDY)$/.test(id)) sc += wave < 50 ? 25 : 15;
        // Rare Candy ignora o limite de nível: com o time travado no limite, é o único jeito de subir antes da luta
        if (/^(RARE_CANDY|RARER_CANDY)$/.test(id)) {
          try { const cap = SCENE.getMaxExpLevel(); if (party.some(p => !p.isFainted() && p.level >= cap && p.level < FINAL_CAP())) sc += 10; } catch {}
          if (!party.some(p => !p.isFainted() && p.level < FINAL_CAP())) sc -= 60;   // v0.24.9: ninguém pode subir sem ajudar o Dynamax Cannon
        }
        // v0.21: antes das lutas fixas do começo (líder da 50, rival da 55) o time costuma chegar 3-4 níveis atrás
        if (wave >= 40 && wave < 56 && /^(RARE_CANDY|RARER_CANDY)$/.test(id)) {
          try { const lv = party.filter(p => !p.isFainted()).map(p => p.level); if (lv.length && Math.min(...lv) < wave * 0.7) sc += 15; } catch {}
        }
        return { i, sc, id, type: t };
      });
      scored.sort((a, b) => b.sc - a.sc);
      // PP Up / PP Max: vale quando um golpe forte do time tem pouco PP
      for (const x of scored) {
        if (!/^PP_(UP|MAX)$/.test(x.id)) continue;
        const pt = ppUpTarget(party);
        x.sc += pt ? (pt.max <= 10 ? 25 : 15) : -20;
      }
      // Mint: vale se a natureza nova melhora alguém do time
      for (const x of scored) {
        if (!/^MINT/.test(x.id)) continue;
        const n = x.type?.nature;
        const mt = typeof n === "number" ? mintTarget(n, party) : null;
        if (mt) { x.sc += 15 + 15 * mt.gain; x.mint = mt; } else x.sc -= 40;
      }
      // Memory Mushroom: só vale se algum golpe esquecido melhora alguém
      for (const x of scored) {
        if (!/MEMORY_MUSHROOM/.test(x.id)) continue;
        let mp = null; try { mp = mushroomPlan(); } catch (e) { console.warn(e); }
        if (mp) { x.sc += 25 + 60 * Math.min(1, mp.gain); x.mush = mp; } else x.sc -= 40;
      }
      // Exp Share / Exp Balance: valem mais quando tem gente muito atrasada de nível
      try {
        const lv = party.filter(p => !p.isFainted()).map(p => p.level || 0);
        const gap = Math.max(...lv) - Math.min(...lv);
        for (const x of scored) if (/^EXP_SHARE|^EXP_BALANCE/.test(x.id) && gap >= 10) x.sc += 20;
        for (const x of scored) if (x.id === "MAP" && !CONFIG.escolherBioma) x.sc -= 20;
      } catch {}
      scored.sort((a, b) => b.sc - a.sc);
      // DNA Splicer: só vale se existir uma fusão que deixe o time mais forte
      const dna = scored.find(x => /DNA_SPLICERS/.test(x.id));
      if (dna) {
        let plan = null; try { plan = CONFIG.usarFusao ? fusionPlan() : null; } catch (e) { console.warn(e); }
        if (plan) { dna.sc += 45 + plan.score * 100; dna.plan = plan; scored.sort((a, b) => b.sc - a.sc); }
        else return scored.filter(x => x !== dna);
      }
      return scored;
    } catch { return null; }
  }

  // ---------------- compras na loja e reroll ----------------
  // Itens da loja não têm "id"; usa a chave de tradução (ex.: "modifierType:ModifierType.POTION" -> POTION)
  const typeId = t => String(t?.id || (t?.localeKey || "").split(".").pop() || "");
  async function shopBuyOrReroll() {
    const h = SCENE.ui.getHandler();
    if (!h || !Array.isArray(h.shopOptionsRows) || typeof h.setRowCursor !== "function") return false;
    const wave = SCENE.currentBattle?.waveIndex || 0;
    if (ctx.shopWave !== wave) { ctx.shopWave = wave; ctx.shopBuys = 0; ctx.rerolls = 0; }
    const money = SCENE.money || 0;
    const party = SCENE.getPlayerParty();
    const items = [];
    h.shopOptionsRows.forEach((row, k) => row.forEach((o, c) => items.push({
      row: h.shopOptionsRows.length - k + 1, c,
      id: typeId(o.modifierTypeOption?.type), cost: o.modifierTypeOption?.cost || 0,
    })));
    const reviveCost = Math.max(0, ...items.filter(x => x.id === "REVIVE").map(x => x.cost));
    // time muito machucado (soma) também é emergência: guarda só 1 Revive em vez de 2
    const missFrac = (() => { let m = 0, t = 0; for (const p of party) { if (p.isFainted()) continue; m += p.getMaxHp() - p.hp; t += p.getMaxHp(); } return t ? m / t : 0; })();
    const reserve = Math.max(reviveCost, 1) * (wave >= 150 || missFrac > 0.3 ? 1 : 2); // guarda dinheiro pra emergência
    const afford = (x, keep = 0) => x.cost > 0 && money - x.cost >= keep;
    const find = (ids, keep = 0) => { for (const id of ids) { const x = items.find(i => i.id === id && afford(i, keep)); if (x) return x; } return null; };
    // v0.21: luta fixa a 1-2 ondas: chega curado e com todo mundo de pé
    // v0.24.7 (log 16: gastou ₽2,9 mil em Hyper Potion antes do chefe selvagem da 110 e chegou sem dinheiro na 114/115):
    // gastar tudo em cura só antes das lutas fixas; onda terminada em 0 é chefe selvagem e depois dela o time é curado de graça
    const nextKey = KEY_WAVES.has(wave + 1) || (wave >= 100 && KEY_WAVES.has(wave + 2));
    // v0.25 (cópia local, onda 50: Reshiram entrou no chefe com 68% da vida e ₽3,8 mil parados): a onda X0 é chefe ou
    // líder e depois dela a cura é de graça, então o que não for gasto antes dela não ajuda em nada
    const bossNext = wave % 10 === 9;
    const healFree = freeHealNext(wave);
    if (healFree && ctx.healFreeLogged !== wave) { ctx.healFreeLogged = wave; log(`Onda ${wave} terminou: o time é curado de graça na próxima; não compro cura nem revive.`); }
    // v0.24.15 (log 22: comprou 3 Revives por ₽10,5 mil nas ondas 105-106, a 111 curou todo mundo de graça e ele chegou
    // na 114/115 com ₽400 e ₽5): se a cura grátis vem antes da próxima luta fixa e ainda há 3+ de pé, não gasta com cura
    const healAt = Math.floor(wave / 10) * 10 + 10;
    // v0.24.18 (log 23: guardou ₽23 mil nas ondas 116-119 e chegou na Misty da 120 com 1 desmaiado e o resto pela metade):
    // a onda terminada em 0 é chefe selvagem ou líder de ginásio, então a partir da X7 volta a comprar normalmente
    let keyBefore = healAt - wave <= 3; for (let w = wave + 1; w <= healAt; w++) if (KEY_WAVES.has(w)) keyBefore = true;
    const aliveN = party.filter(p => !p.isFainted()).length;
    const strongDown = party.slice().sort((a, b) => statSum(b) - statSum(a)).slice(0, 2).some(p => p.isFainted() || p.hp < p.getMaxHp() * 0.4);
    const coast = CONFIG.modoDeJogo === "classico" && !healFree && !keyBefore && aliveN >= 3 && healAt < 200 && !strongDown && money < reviveCost * 6;
    if (coast && party.some(p => p.isFainted() || p.hp < p.getMaxHp() * 0.5) && ctx.coastLogged !== wave) { ctx.coastLogged = wave; log(`Onda ${wave}: a cura grátis vem depois da onda ${healAt} e não tem luta fixa antes; guardando dinheiro (${aliveN} de pé).`); }
    const fainted = !healFree && !coast && party.some(p => p.isFainted());
    // muito dinheiro sobrando (log 13/12: chegou na onda 195 com ₽75 mil parado): cura mais cedo e faz mais reroll
    const rich = money > Math.max(reviveCost, 500) * 10;
    const hurt = !healFree && !coast && party.some(p => !p.isFainted() && p.hp < p.getMaxHp() * (nextKey || bossNext ? 0.85 : rich ? 0.8 : 0.5));
    const statused = !healFree && party.some(p => !p.isFainted() && p.status?.effect);
    let buy = null, why = "";
    if (ctx.shopBuys < (nextKey || bossNext ? 12 : 5)) {
      // Revive comum (metade da vida) custa bem menos; Max Revive só antes de luta importante ou com dinheiro sobrando
      // v0.22.4 (log 14/12, onda 109: comprou Max Revive e depois a recompensa grátis também era Max Revive):
      // se as recompensas já trazem revive pra todo mundo que caiu, não compra
      const nFaint = party.filter(p => p.isFainted()).length;
      const freeRev = (h.options || []).reduce((n, o) => { const id = typeId(o.modifierTypeOption?.type); return n + (id === "SACRED_ASH" ? 6 : /REVIVE/.test(id) ? 1 : 0); }, 0);
      if (fainted && freeRev >= nFaint && ctx.revSkipWave !== wave) { ctx.revSkipWave = wave; log(`Não vou comprar revive: a recompensa grátis já tem (${nFaint} desmaiado).`); }
      if (!buy && fainted && freeRev < nFaint) { buy = find(nextKey || money > reviveCost * 6 ? ["MAX_REVIVE", "REVIVE", "SACRED_ASH"] : ["REVIVE", "MAX_REVIVE", "SACRED_ASH"]); why = "reviver quem desmaiou"; }
      // poção: em onda comum guarda dinheiro pra um Revive; antes de luta importante gasta o que precisar
      if (!buy && hurt) {
        // a poção mais barata que cura quase tudo do mais machucado; senão a que mais cura
        const keep = nextKey || (bossNext && !KEY_WAVES.has(wave + 2)) ? 0 : reserve * (bossNext ? 0.5 : 1);
        const opts = items.filter(x => POTION_SPEC[x.id] && afford(x, keep)).map(x => ({ x, g: potionGain(x.id, party) })).filter(o => o.g >= 0.15);
        const worst = (() => { let w = 0; for (const p of party) if (!p.isFainted()) w = Math.max(w, 1 - p.hp / p.getMaxHp()); return w; })();
        const full = opts.filter(o => o.g >= worst * 0.8).sort((a, b) => a.x.cost - b.x.cost);
        const pick = full[0] || opts.sort((a, b) => b.g - a.g)[0];
        if (pick) { buy = pick.x; why = nextKey ? "curar antes de luta importante" : "curar quem está machucado"; }
      }
      if (!buy && statused) { buy = find(["FULL_HEAL"], reserve); why = "curar status"; }
      // PP baixo no líder (algum golpe com menos de 25%): Ether/Elixir
      if (!buy) {
        const lowPP = party.some(p => !p.isFainted() && p.getMoveset().some(pm => { try { return pm.getMovePp() > 0 && pm.ppUsed >= pm.getMovePp() * 0.75; } catch { return false; } }));
        if (lowPP) { buy = find(["MAX_ELIXIR", "ELIXIR", "MAX_ETHER", "ETHER"], reserve); why = "recuperar PP"; }
      }
    }
    if (buy) {
      ctx.shopBuys++;
      ctx.lastRewardId = buy.id; ctx.lastRewardType = null;
      log(`Comprando ${buy.id} por ₽${buy.cost} (${why}). Dinheiro: ₽${money}.`);
      if (h.rowCursor === 0 && h.cursor === 3) h.setCursor(0);
      h.setRowCursor(buy.row); h.setCursor(buy.c);
      await sleep(250);
      await press("ACTION");
      return true;
    }

    // Reroll: só quando as recompensas estão fracas e sobra dinheiro (gasta mais no fim da run, como as guias recomendam)
    const order = shopOrder();
    const best = order && order[0] ? order[0].sc : 99;
    const cost = typeof h.rerollCost === "number" ? h.rerollCost : -1;
    const keySoon = [1, 2, 3].some(k => KEY_WAVES.has(wave + k));      // luta fixa chegando: guarda dinheiro pra cura
    const maxRerolls = rich ? (wave >= 150 ? 8 : 4) : keySoon ? 0 : wave >= 150 ? 3 : 1;
    const keep = rich ? Math.max(reviveCost, 500) * 6 : reserve * (wave >= 150 ? 1 : 3);
    const bar = CONFIG.rerollSeMelhorMenorQue + (rich ? 20 : 0);
    // Trava de raridade (Lock Capsule): botão na linha de cima (cursor 3) só aparece com o item.
    // Liga quando as recompensas atuais têm raridade alta (vale manter Ultra/Rogue/Master e só trocar o item);
    // desliga quando a raridade é baixa (aí o reroll normal é mais barato e pode subir de raridade).
    try {
      if (h.lockRarityButtonContainer?.visible && (ctx.lockToggles || 0) < 2 && ctx.lockWave !== wave + ":" + ctx.rerolls) {
        const tiers = (h.options || []).map(o => o.modifierTypeOption?.type?.tier ?? 0);
        const avg = tiers.length ? tiers.reduce((a, b) => a + b, 0) / tiers.length : 0;
        const wantLock = best < bar && (avg >= 2 || tiers.some(t => t >= 3));
        if (ctx.lockWaveN !== wave) { ctx.lockWaveN = wave; ctx.lockToggles = 0; }
        if (!!SCENE.lockModifierTiers !== wantLock) {
          ctx.lockToggles = (ctx.lockToggles || 0) + 1; ctx.lockWave = wave + ":" + ctx.rerolls;
          log(wantLock ? `Travando raridade (recompensas de raridade alta: ${tiers.join("/")}).` : `Destravando raridade (recompensas comuns).`);
          h.setRowCursor(0); h.setCursor(3);
          await sleep(250);
          await press("ACTION");
          await sleep(150);
          // v0.25.1: do botão da trava (cursor 3) direto pras recompensas o jogo calcula uma posição que não existe (ex.: 8 de 6),
          // e escolher ali congela a tela pra sempre, até depois de recarregar
          try { const h2 = SCENE.ui.getHandler(); if (h2 === h && h.rowCursor === 0 && h.cursor === 3) h.setCursor(0); } catch {}
          return true;
        }
      }
    } catch (e) { console.warn(e); }
    if (cost > 0 && best < bar && ctx.rerolls < maxRerolls && money - cost >= keep) {
      ctx.rerolls++;
      log(`Recompensas fracas (melhor nota ${Math.round(best)}); reroll por ₽${cost}.`);
      h.setRowCursor(0); h.setCursor(0);
      await sleep(250);
      await press("ACTION");
      return true;
    }
    return false;
  }


  // ---------------- fusão (DNA Splicer) ----------------
  // Tabela de tipos: atacante -> [super efetivo], [pouco efetivo], [imune]. Ordem do jogo: 0 Normal ... 17 Fada.
  const TYPE_CHART = {
    0: [[], [5, 8], [7]], 1: [[0, 5, 8, 14, 16], [2, 3, 6, 13, 17], [7]], 2: [[1, 6, 11], [5, 8, 12], []],
    3: [[11, 17], [3, 4, 5, 7], [8]], 4: [[3, 5, 8, 9, 12], [6, 11], [2]], 5: [[2, 6, 9, 14], [1, 4, 8], []],
    6: [[11, 13, 16], [1, 2, 3, 7, 8, 9, 17], []], 7: [[7, 13], [16], [0]], 8: [[5, 14, 17], [8, 9, 10, 12], []],
    9: [[6, 8, 11, 14], [5, 9, 10, 15], []], 10: [[4, 5, 9], [10, 11, 15], []], 11: [[4, 5, 10], [2, 3, 6, 8, 9, 11, 15], []],
    12: [[2, 10], [11, 12, 15], [4]], 13: [[1, 3], [8, 13], [16]], 14: [[2, 4, 11, 15], [8, 9, 10, 14], []],
    15: [[15], [8], [17]], 16: [[7, 13], [1, 16, 17], []], 17: [[1, 15, 16], [3, 8, 9], []],
  };
  const effVs = (atk, defTypes) => defTypes.reduce((m, d) => { const r = TYPE_CHART[atk]; return m * (r[2].includes(d) ? 0 : r[0].includes(d) ? 2 : r[1].includes(d) ? 0.5 : 1); }, 1);
  // Nota defensiva: soma de log2 da efetividade de cada tipo atacante (menor = mais resistente)
  const defScore = types => { let s2 = 0; for (let a = 0; a < 18; a++) { const e = effVs(a, types); s2 += e === 0 ? -3 : Math.log2(e); } return s2; };
  const formOf = p => { try { return p.getSpeciesForm(); } catch { return p.species; } };
  const fusedTypes = (a, b) => {
    const fa = formOf(a), fb = formOf(b);
    const t1 = fa.type1;
    let t2 = fa.type2 ?? null;
    if (fb.type2 !== null && fb.type2 !== undefined && fb.type2 !== t1) t2 = fb.type2;
    else if (fb.type1 !== t1) t2 = fb.type1;
    return t2 === null || t2 === undefined || t2 === t1 ? [t1] : [t1, t2];
  };
  const baseOf = p => (formOf(p)?.baseStats || []).slice(0, 6);
  const typesOf = p => { const f = formOf(p); return f.type2 === null || f.type2 === undefined ? [f.type1] : [f.type1, f.type2]; };
  // Procura a melhor dupla: A (fica, mantém nível/golpes/habilidade) recebe B (sai do time).
  function fusionPlan() {
    if (!sceneOK()) return null;
    const party = SCENE.getPlayerParty();
    if (party.length < 3) return null;                         // não encolhe demais o time
    const ok = p => p && !p.isFainted() && !(p.isFusion && p.isFusion());
    const power = p => (p.level || 0) * 1000 + statSum(p);
    const rank = party.slice().sort((x, y) => power(y) - power(x));
    const bstOf = p => baseOf(p).reduce((x, y) => x + y, 0);
    const val = p => (p.level || 1) * bstOf(p);
    const vTop = Math.max(...party.map(val));
    let best = null;
    for (const a of party) {
      if (!ok(a) || rank.indexOf(a) >= 3) continue;             // A precisa ser um dos 3 mais fortes (ele mantém o nível)
      const ba = baseOf(a), ta = typesOf(a);
      if (ba.length < 6) continue;
      const bstA = ba.reduce((x, y) => x + y, 0);
      const mainAtk = (() => { try { return a.getStat(1) >= a.getStat(3) ? 1 : 3; } catch { return 1; } })();
      for (const b of party) {
        if (b === a || !ok(b) || (!CONFIG.focoEmVencer && (isTarget(b) || isTarget({ name: b.species?.name })))) continue;
        const bb = baseOf(b); if (bb.length < 6) continue;
        const bf = ba.map((v, i) => Math.ceil((v + bb[i]) / 2));
        const bstF = bf.reduce((x, y) => x + y, 0);
        const tf = fusedTypes(a, b);
        // valor = nível x atributos base. A fusão usa o nível de A; perder B custa conforme o quanto B ainda ajuda
        const w = 0.6 * Math.min(1, (b.level || 1) / Math.max(1, a.level || 1)) ** 2;
        let gain = ((a.level || 1) * bstF - val(a) - w * val(b)) / vTop;
        gain += 0.5 * (bf[mainAtk] - ba[mainAtk]) / Math.max(1, ba[mainAtk]) * 0.3; // atributo de ataque principal
        gain += 0.02 * (defScore(ta) - defScore(tf));             // menos fraquezas = melhor
        // golpes de A que ganham STAB com o tipo novo
        try { for (const pm of a.getMoveset()) { const mv = pm?.getMove(); if (mv && mv.category !== 2 && tf.includes(mv.type) && !ta.includes(mv.type)) gain += 0.04; } } catch {}
        const score = gain;
        if (score >= 0.08 && (!best || score > best.score)) best = { a: a.id, b: b.id, score, an: a.name, bn: b.name, types: tf, bst: bstF, bstA };
      }
    }
    return best;
  }
  // ---------------- redistribuir itens entre o time ----------------
  // Itens de batalha vão pro Pokémon mais forte; ovos de XP pro mais atrasado; Charcoal/Mystic Water etc. pra quem usa o tipo.
  const CARRY_ITEMS = /^(LEFTOVERS|SHELL_BELL|KINGS_ROCK|FOCUS_BAND|QUICK_CLAW|MULTI_LENS|WIDE_LENS|SCOPE_LENS|GRIP_CLAW|REVIVER_SEED|BATON|SOUL_DEW|TOXIC_ORB|FLAME_ORB)$/;
  const EXP_ITEMS = /^(LUCKY_EGG|GOLDEN_EGG)$/;
  function rebalanceItems() {
    if (!sceneOK() || typeof SCENE.tryTransferHeldItemModifier !== "function" || typeof SCENE.findModifiers !== "function") return;
    const wave = SCENE.currentBattle?.waveIndex || 0;
    if (ctx.rebalWave === wave) return;
    ctx.rebalWave = wave;
    const party = SCENE.getPlayerParty().filter(p => p && !p.isFainted());
    if (party.length < 2) return;
    const power = p => (p.level || 0) * 1000 + statSum(p);
    const strongest = party.slice().sort((a, b) => power(b) - power(a))[0];
    const lowest = party.slice().sort((a, b) => (a.level || 0) - (b.level || 0))[0];
    const typeUser = t => party.slice().sort((a, b) => {
      const u = p => { let b2 = 0; try { for (const pm of p.getMoveset()) { const mv = pm?.getMove(); if (mv && mv.type === t && mv.category !== 2) b2 = Math.max(b2, mv.power * (isType(p, t) ? 1.5 : 1)); } } catch {} return b2 * 1000 + power(p) / 1000; };
      return u(b) - u(a);
    })[0];
    let mods = [];
    try { mods = SCENE.findModifiers(m => m && m.pokemonId !== undefined && m.isTransferable && typeof m.getMaxStackCount === "function"); } catch { return; }
    let moves = 0;
    for (const m of mods) {
      if (moves >= 4) break;
      const id = String(m.type?.id || "");
      const holder = SCENE.getPlayerParty().find(p => p.id === m.pokemonId);
      if (!holder) continue;
      let to = null;
      if (EXP_ITEMS.test(id)) { if ((holder.level || 0) > (lowest.level || 0) + 3) to = lowest; }
      else if (/^ATTACK_TYPE_BOOSTER/.test(id) || typeof m.moveType === "number") {
        const t = typeof m.moveType === "number" ? m.moveType : m.type?.moveType;
        if (typeof t === "number") { const u = typeUser(t); if (u && u !== holder) to = u; }
      } else if (CARRY_ITEMS.test(id)) { if (holder !== strongest && (holder.isFainted() || power(strongest) > power(holder) * 1.15)) to = strongest; }
      if (!to || to === holder) continue;
      try {
        if (SCENE.tryTransferHeldItemModifier(m, to, false, m.stackCount || 1, true, false, false)) {
          moves++;
          log(`Passando ${id} de ${holder.name} pra ${to.name}.`);
        }
      } catch (e) { console.warn(e); }
    }
  }

  // ---------------- tela do time (troca ao desmaiar, aplicar item) ----------------
  function partyCandidates() {
    const h = SCENE.ui.getHandler();
    const mode = h.partyUiMode;
    const party = SCENE.getPlayerParty();
    const battlers = (SCENE.currentBattle && SCENE.currentBattle.double) ? 2 : 1;
    const idx = party.map((p, i) => i);
    const hpr = p => p.hp / Math.max(1, p.getMaxHp());
    if (mode === 0 || mode === 1 || mode === 2) {           // trocar / desmaiou / início da batalha
      const enemies = SCENE.getEnemyField().filter(e => e && !e.isFainted());
      const score = p => {
        // 1x1: quem ganha a troca de golpes (aguenta + derruba + velocidade), com bônus de Intimidate
        if (enemies.length === 1 && !(SCENE.currentBattle && SCENE.currentBattle.double)) {
          try {
            const e = enemies[0];
            let m = matchup(p, e, true);
            if (hasAb(p, AB.INTIMIDATE) && physicalAttacker(e, p)) m += 1;
            return 1000 + m * 10 + hpr(p);
          } catch {}
        }
        // v0.24.6: dupla contra um inimigo só (fase 2 do chefe final): quem causa mais dano antes de cair
        if (enemies.length === 1) { try { return 1000 + bossLifeValue(p, enemies[0]).v / 10; } catch {} }
        let sc = 0;
        try { sc = Math.max(0, ...p.getMoveset().map(pm => evalMove(p, pm.getMove(), enemies))); } catch {}
        return sc * (0.5 + 0.5 * hpr(p));
      };
      const sc = {};
      for (const i of idx) if (i >= battlers && !party[i].isFainted()) sc[i] = score(party[i]);
      // treinador: não gasta a única boa resposta pro ás se outro também resolve agora
      if (SCENE.currentBattle?.trainer && enemies.length === 1 && Object.keys(sc).length >= 2) {
        const base = { ...sc };
        for (const i in base) {
          const alt = Object.keys(base).some(j => j !== i && base[i] - base[j] < 30);   // outro quase tão bom agora
          const rv = alt ? reserveValue(party[i], party) : 0;
          if (rv > 0) { sc[i] -= 8 * rv; log(`Guardando ${party[i].name} pro resto do time do treinador.`); }
        }
      }
      if (mode === 1 && teamPlanOn() && Object.keys(sc).length >= 2) {
        try { const R = teamPlan(-1); if (R) for (const i in sc) if (R[i] !== undefined) sc[i] = 1e4 + R[i] * 1000 + sc[i] / 1000; } catch (e) { console.warn("plano", e); }
      }
      const list = Object.keys(sc).map(Number).sort((a, b) => sc[b] - sc[a]);
      if ((mode === 0 || mode === 2) && ctx.switchTarget >= 0 && list.includes(ctx.switchTarget)) {
        const t = ctx.switchTarget; ctx.switchTarget = -1;
        return [t, ...list.filter(i => i !== t)];
      }
      if (list.length > 1 && ctx.partyTried && !ctx.partyTried.size) {
        try { const a = searchPick("party" + mode, { type: "switch", target: list[0] }, () => benchAlts(list, "switch")); if (a && list.includes(a.target)) return [a.target, ...list.filter(i => i !== a.target)]; } catch (e) { console.warn(e); }
      }
      return list;
    }
    if (mode === 3) return idx.filter(i => party[i].isFainted());  // Revival Blessing
    if (mode === 9) {                                                // fusão: primeiro A (fica), depois B (entra em A)
      const fp = ctx.fusePlan;
      const ia = fp ? party.findIndex(p => p.id === fp.a) : -1, ib = fp ? party.findIndex(p => p.id === fp.b) : -1;
      if (ia < 0 || ib < 0) { log("Tela de fusão aberta sem plano; cancelando."); return []; }
      if (!h.transferMode) return [ia];
      log(`Fundindo ${fp.bn} em ${fp.an}.`);
      ctx.fusePlan = null;
      return [ib];
    }
    if (mode === 10) return ctx.releaseTarget >= 0 ? [ctx.releaseTarget] : [];  // soltar para abrir vaga
    if (mode === 7) {                                                // Memory Mushroom: quem reaprende
      let mp = ctx.mushPlan; if (!mp) { try { mp = mushroomPlan(); } catch {} ctx.mushPlan = mp; }
      const i = mp ? party.findIndex(p => p.id === mp.id) : -1;
      if (i < 0) { log("Memory Mushroom sem plano; voltando."); return []; }
      return [i];
    }
    const id = ctx.lastRewardId || "";
    if (/REVIVE|SACRED_ASH/.test(id)) {                       // revive primeiro o mais forte (shiny ganha um extra pela sorte)
      const rv = i => { const p = party[i]; let l = 0; try { l = p.getLuck ? p.getLuck() : 0; } catch {} return ((p.level || 0) * 1000 + statSum(p)) * (1 + 0.1 * l); };
      const fl = idx.filter(i => party[i].isFainted()).sort((a, b) => rv(b) - rv(a));
      // v0.22.5 (log 15/12): Max Revive na onda 197 não reviveu a Ursaluna e nada apareceu no log; agora registra o alvo
      if (fl.length) log(`${id} em ${party[fl[0]].name}.`); else log(`${id}: ninguém desmaiado.`);
      return fl.concat(idx);
    }
    if (/^FULL_HEAL/.test(id)) return idx.filter(i => !party[i].isFainted() && party[i].status?.effect).concat(idx.filter(i => !party[i].isFainted()));
    if (/POTION|FULL_RESTORE|FULL_HEAL/.test(id)) return idx.filter(i => !party[i].isFainted()).sort((a, b) => hpr(party[a]) - hpr(party[b])).concat(idx);
    return itemTargets(h, mode, id, party, idx);
  }
  // Quem pode e quem deve receber o item: respeita o filtro do próprio jogo (Mega Stone, item de evolução,
  // TM compatível, limite de itens) e escolhe o Pokémon que mais aproveita.
  function itemTargets(h, mode, id, party, idx) {
    const rt = ctx.lastRewardType || {};
    const valid = i => {
      const p = party[i];
      try { if (typeof h.selectFilter === "function" && h.selectFilter(p)) return false; } catch {}
      if (mode === 6) {                                                     // TM
        const mid = h.tmMoveId;
        try { if (p.getMoveset().some(m => m && m.moveId === mid)) return false; } catch {}
        try { if (p.isTmCompatible && !p.isTmCompatible(mid)) return false; } catch {}
      }
      return true;
    };
    const ok = idx.filter(valid);
    const alive = ok.filter(i => !party[i].isFainted());
    const lvl = i => party[i].level || 0;
    const power = i => { try { return lvl(i) * 1000 + statSum(party[i]); } catch { return lvl(i); } };
    const byPower = arr => arr.slice().sort((a, b) => power(b) - power(a));
    let order;
    if (mode === 14 || mode === 15) order = byPower(ok);                    // evolução / Mega / G-Max: só quem o jogo aceita
    else if (mode === 6) {                                                  // TM: quem mais melhora o conjunto de golpes
      const g = i => moveGain(party[i], h.tmMoveId);
      order = alive.slice().sort((a, b) => (g(b) - g(a)) || (power(b) - power(a)));
    }
    else if (mode === 5 && /^PP_(UP|MAX)$/.test(id)) {                       // PP Up/Max: golpe forte de pouco PP
      const pt = ppUpTarget(party.filter((p, i) => alive.includes(i)));
      if (!pt) { log("PP Up não ajuda ninguém; voltando."); return []; }
      ctx.moveOpt = pt.slot;
      log(`${id} no ${pt.name} de ${pt.p.name}.`);
      order = [party.indexOf(pt.p)];
    }
    else if (mode === 5) {                                                  // Ether / PP Up: quem tem menos PP
      const ppr = i => { try { const ms = party[i].getMoveset().filter(Boolean); return ms.reduce((a, m) => a + (m.getMovePp() - m.ppUsed) / Math.max(1, m.getMovePp()), 0) / Math.max(1, ms.length); } catch { return 1; } };
      order = alive.slice().sort((a, b) => ppr(a) - ppr(b));
      try {                                                                   // Ether: o golpe com menos PP
        const ms = party[order[0]].getMoveset(); let lo = 0, lr = 2;
        ms.forEach((m, k) => { if (!m) return; const r = (m.getMovePp() - m.ppUsed) / Math.max(1, m.getMovePp()); if (r < lr) { lr = r; lo = k; } });
        if (/ETHER/.test(id)) ctx.moveOpt = lo;
      } catch {}
    } else if (/RARE_CANDY|RARER_CANDY/.test(id)) {
      // Rare Candy passa do limite de nível da onda (o EXP para no limite, o doce não): vai pro mais forte que já
      // está travado no limite; se ninguém está no limite, pro mais atrasado (ele ainda ganha EXP normal depois).
      let cap = 9999; try { cap = SCENE.getMaxExpLevel(); } catch {}
      // v0.24.9 (código do jogo): o Dynamax Cannon do E-Max Eternatus bate até 2x mais em quem passa do limite da
      // onda 200 (dobra com 10 níveis acima). Ninguém passa do limite final por doce.
      const fcap = FINAL_CAP();
      const room = alive.filter(i => lvl(i) < fcap);
      if (!room.length) { log(`Rare Candy: todo mundo já está no nível ${fcap} (passar disso deixa o Dynamax Cannon mais forte); voltando.`); return []; }
      const capped = room.filter(i => lvl(i) >= cap);
      order = capped.length ? byPower(capped).concat(room.filter(i => lvl(i) < cap).sort((a, b) => lvl(a) - lvl(b)))
                            : room.slice().sort((a, b) => lvl(a) - lvl(b));
    } else if (/LUCKY_EGG|GOLDEN_EGG/.test(id)) order = alive.slice().sort((a, b) => lvl(a) - lvl(b)); // EXP pro mais atrasado
    else if (/^MINT/.test(id) && typeof rt.nature === "number") {
      const gainOf = i => natureScore(party[i], rt.nature) - natureScore(party[i], natureOf(party[i]));
      order = alive.filter(i => gainOf(i) >= 0.5).sort((a, b) => gainOf(b) * power(b) - gainOf(a) * power(a));
      if (!order.length) { log("Mint não melhora ninguém; voltando."); return []; }
    }
    else if (/TERA_SHARD/.test(id) && typeof rt.teraType === "number") {
      // Tera Shard: vai pra quem tem golpe forte desse tipo (o Tera dá STAB) e ainda não tem esse Tera
      const useOf = i => { try { if (party[i].getTeraType() === rt.teraType) return -1; let b = 0; for (const pm of party[i].getMoveset()) { const mv = pm?.getMove(); if (mv && mv.type === rt.teraType && mv.category !== 2) b = Math.max(b, mv.power); } return b; } catch { return 0; } };
      order = alive.filter(i => useOf(i) > 0).sort((a, b) => (useOf(b) - useOf(a)) || (power(b) - power(a)));
      if (!order.length) { log("Tera Shard não serve pra ninguém; voltando."); return []; }
    }
    else if (/ATTACK_TYPE_BOOSTER/.test(id) && typeof rt.moveType === "number") {
      const useOf = i => { try { let b = 0; for (const pm of party[i].getMoveset()) { const mv = pm?.getMove(); if (mv && mv.type === rt.moveType && mv.category !== 2) b = Math.max(b, mv.power * (isType(party[i], rt.moveType) ? 1.5 : 1)); } return b; } catch { return 0; } };
      order = alive.slice().sort((a, b) => (useOf(b) - useOf(a)) || (power(b) - power(a)));
    } else order = byPower(alive);                                          // itens de segurar / vitaminas: o mais forte
    if (ok.length === 0) log(`Nenhum Pokémon pode usar ${id || "esse item"}; voltando.`);
    else if (order[0] !== undefined && order[0] !== 0) log(`Dando ${id || "o item"} pra ${party[order[0]]?.name}.`);
    return order;
  }
  async function scenePartyAct() {
    const h = SCENE.ui.getHandler();
    if (typeof h.partyUiMode !== "number") return false;
    // v0.24.2 (Leo, 23/12: "fica selecionando o sumário do Toedscruel"): abrir o Resumo e voltar zerava a lista de
    // quem já foi tentado, e o bot escolhia o mesmo Pokémon pra sempre. Agora a lista vale pra onda/turno/tela.
    const pkey = `${SCENE.currentBattle?.waveIndex || 0}:${SCENE.currentBattle?.turn || 0}:${h.partyUiMode}`;
    if (ctx.partyKey !== pkey || (ctx.sameModeActs === 0 && ctx.prevMode !== "SUMMARY")) { ctx.partyKey = pkey; ctx.partyTried = new Set(); }
    if (h.optionsMode) { await press("CANCEL"); await sleep(250); }  // fecha menu aberto de tentativa anterior
    let cands = [...new Set(partyCandidates())].filter(i => !ctx.partyTried.has(i));
    // v0.25.2 (laboratório: 17 mil voltas na recompensa do evento da onda 177): em alguns eventos, voltar reabre a mesma
    // escolha pra sempre. Na 3ª vez aceita qualquer um que o jogo deixar.
    const nk = `${SCENE.currentBattle?.waveIndex || 0}:${h.partyUiMode}:${ctx.lastRewardId || ""}`;
    if (!cands.length && ctx.noneKey === nk && ctx.noneN >= 2) cands = SCENE.getPlayerParty().map((p, i) => i).filter(i => !ctx.partyTried.has(i));
    if (!cands.length) {
      ctx.noneN = ctx.noneKey === nk ? ctx.noneN + 1 : 1; ctx.noneKey = nk;
      log("Nenhum Pokémon serve aqui; voltando.");
      // log 14/12 (onda 105, Bug-Type Superfan): a opção do evento abria a escolha de Pokémon, ninguém servia,
      // o bot voltava e escolhia a mesma opção de novo por 2h20. Agora a opção que falhou fica bloqueada na onda.
      try {
        const wv = SCENE.currentBattle?.waveIndex || 0;
        if (SCENE.currentBattle?.mysteryEncounter && ctx.mePick != null) {
          if (ctx.meFailWave !== wv) { ctx.meFailWave = wv; ctx.meFail = new Set(); }
          ctx.meFail.add(ctx.mePick);
        }
      } catch {}
      await press("CANCEL");
      return true;
    }
    const target = cands[0];
    const targetName = SCENE.getPlayerParty()[target]?.name;
    ctx.partyTried.add(target);
    const slotCount = SCENE.getPlayerParty().length;
    let c = typeof h.cursor === "number" ? h.cursor : 0, n = 0;
    while (c !== target && n < 10) { c = c < 6 ? (c < slotCount - 1 ? c + 1 : 6) : 0; n++; }
    await press("DOWN", n);
    await press("ACTION");                 // abre as opções do Pokémon
    await sleep(350);
    if (h.partyUiMode === 7) {                                         // Memory Mushroom: escolhe o golpe direto pelo índice
      const mp = ctx.mushPlan; ctx.mushPlan = null;
      if (mp && h.optionsMode && typeof h.selectCallback === "function") {
        log(`${mp.pn} reaprende ${mp.mn}.`);
        const cb = h.selectCallback, cur = h.cursor;
        try { if (typeof h.selectFilter === "function" && h.selectFilter(SCENE.getPlayerParty()[cur])) { await press("CANCEL"); return true; } } catch {}
        try { h.clearOptions(); } catch {}
        cb(cur, mp.k);
        return true;
      }
      await press("CANCEL");
      return true;
    }
    if (h.partyUiMode === 5 && ctx.moveOpt > 0) await press("DOWN", ctx.moveOpt);   // escolhe o golpe (PP Up/Ether)
    ctx.moveOpt = -1;
    // a 1ª opção tem que ser a ação (Mandar/Passar/Reviver/Aplicar/Ensinar...); se for Resumo/Pokédex, esse não serve
    try {
      const o0 = Array.isArray(h.options) ? h.options[0] : undefined;
      if (h.optionsMode && (o0 === 6 || o0 === 7 || o0 === -1)) { await press("CANCEL"); await sleep(200); return true; }   // 6 SUMMARY, 7 POKEDEX
    } catch {}
    if (getMode() === "PARTY") await press("ACTION"); // 1ª opção: Mandar / Aplicar / Ensinar
    if ([0, 1, 2].includes(h.partyUiMode)) log(`Mandando ${targetName || "Pokémon " + (target + 1)} pra batalha.`);
    return true;
  }

  // ---------------- tratador por tela ----------------
  async function act(mode) {
    switch (mode) {
      case "TITLE":
        // opção 0 = "Continuar" (se houver run salva) ou "Novo Jogo"
        await press("ACTION");
        return;

      case "OPTION_SELECT":
        if (ctx.lastMainMode === "TITLE" && !ctx.inRun) {
          // escolha do modo: Clássico(0) Diário(1) Desafio(2) Infinito(3)
          const downs = CONFIG.modoDeJogo === "infinito" ? 3 : 0;
          await sleep(300);
          await press("DOWN", downs);
          await press("ACTION");
          log(`Novo jogo no modo ${CONFIG.modoDeJogo}.`);
          await sleep(1000);
          return;
        }
        // Mapa: escolha do próximo bioma
        if (ctx.inRun && sceneOK()) {
          let ph = null; try { ph = SCENE.phaseManager.getCurrentPhase(); } catch {}
          if (ph && ph.phaseName === "SelectBiomePhase") {
            await sleep(1200);                                  // o jogo trava a tecla por 1s
            let k = 0;
            try {
              const h = SCENE.ui.getHandler();
              const labels = (h.options || []).map(o => o.label);
              const c = CONFIG.escolherBioma ? biomeChoice(labels) : null;
              if (c) { k = c.i; log(`Mapa: indo pra ${c.name} (nota ${c.sc.toFixed(2)}, ${Math.round(c.fresh * 100)}% de Pokémon novos). Opções: ${labels.join(", ")}.`); }
            } catch (e) { console.warn(e); }
            if (k > 0) await press("DOWN", k);
            await press("ACTION");
            return;
          }
        }
        // Time cheio depois de captura (bola OU evento misterioso): Resumo / Pokédex / Sim / Não.
        // Antes só reconhecia depois de jogar bola; no evento o bot apertava "Resumo" em loop (ficou 1h47 preso).
        // depois de recarregar a página, o jogo pode voltar direto num evento: ainda não passou por COMMAND,
        // então "inRun" estava falso e o bot apertava "Resumo" pra sempre. Agora confere pela cena do jogo.
        if (!ctx.inRun && sceneOK()) { try { if ((SCENE.currentBattle?.waveIndex || 0) > 0 && ctx.lastMainMode !== "TITLE") ctx.inRun = true; } catch {} }
        let fullPrompt = ctx.inRun && Date.now() - ctx.lastBallAt < 30000;
        if (!fullPrompt && ctx.inRun && sceneOK()) {
          let me = null;
          try { const h = SCENE.ui.getHandler(); me = SCENE.currentBattle?.mysteryEncounter; fullPrompt = Array.isArray(h.options) && h.options.length === 4 && !!me; } catch {}
          if (fullPrompt) {
            // Pokémon que o evento está dando: vê se ele melhora o time (mesma regra da captura normal)
            let mon = null;
            try { mon = me.misc?.pokemon || null; } catch {}
            try { if (!mon) mon = (SCENE.getEnemyParty?.() || []).find(p => p && typeof p.getMoveset === "function") || null; } catch {}
            ctx.catchTarget = mon;
            if (mon) log(`Evento: ${mon.name} quer entrar no time cheio; vendo se agrega.`);
          }
        }
        if (fullPrompt) {
          // time cheio depois de capturar: Resumo / Pokédex / Sim / Não -> escolhe "Não"
          let rel = -1;
          try { if (ctx.catchTarget) rel = releaseTarget(); } catch (e) { console.warn(e); }
          await sleep(300);
          if (rel >= 0) {
            ctx.releaseTarget = rel;
            log(`Time cheio: ${ctx.catchTarget?.name} é mais forte que ${SCENE.getPlayerParty()[rel]?.name}; trocando no time.`);
            await press("UP"); await press("UP");   // "Sim" (3ª opção)
            await press("ACTION");
          } else {
            log("Time cheio: o capturado fica só na Pokédex.");
            await press("UP");                      // "Não" (última opção)
            await press("ACTION");
          }
          return;
        }
        if (ctx.inRun && ctx.sameModeActs >= 4) {              // mesma tela de opções voltando: escolhe a última (Não/Sair)
          log("Tela de opções repetindo; escolhendo a última opção.");
          await press("UP");
        }
        await press("ACTION");
        return;

      case "STARTER_SELECT":
        // a tela some e volta rapidinho quando a run começa; espera para ter certeza
        await sleep(1500);
        if (getMode() !== "STARTER_SELECT") return;
        if (CONFIG.gastarVouchers && ctx.gachaVisit !== S.runs) {    // v0.24.14: uma vez por run, antes de montar o time
          ctx.gachaVisit = S.runs;
          await spendVouchers();
          await waitMode("STARTER_SELECT", 8000);
          return;
        }
        if (ctx.starterTries >= 2) {
          stopBot("Não consegui montar o time. Grave o time de novo (botão 'Gravar time').");
          return;
        }
        if (autoTeamOn() && sceneOK()) await autoBuildTeam(); else await buildTeam();
        await waitMode(m => m !== "STARTER_SELECT", 8000);
        return;

      case "SAVE_SLOT":
        if (ctx.sameModeActs > 0) { await sleep(1000); if (ctx.sameModeActs > 8) await press("ACTION"); return; }
        await sleep(400);
        await press("DOWN", CONFIG.slotDeSave);
        await press("ACTION");
        await sleep(800);
        return;

      case "CONFIRM":
        await sleep(300);
        // Modo "Alternar": "Vai trocar de Pokémon?" no começo da luta -> troca grátis se houver vantagem
        if (sceneOK()) {
          let ph = null;
          try { ph = SCENE.phaseManager.getCurrentPhase(); } catch {}
          // v0.22.1: "Tentar a batalha de novo?" (opção Habilitar Novas Tentativas). Até CONFIG.tentativasPorOnda na mesma onda.
          if (ph && ph.phaseName === "GameOverPhase") {
            const wv = SCENE.currentBattle?.waveIndex || ctx.lastWave || 0;
            // v0.22.5 (log 15/12): a mesma pergunta voltou 2 s depois (o 1º Sim não pegou) e contou 2 tentativas.
            // Dentro de 10 s da última resposta na mesma onda, só repete a resposta sem contar de novo.
            if (ctx.retryAns && ctx.retryAns.w === wv && Date.now() - ctx.retryAns.at < 10000) {
              ctx.retryAns.at = Date.now();
              if (ctx.retryAns.yes) await press("ACTION"); else { await press("DOWN"); await press("ACTION"); }
              return;
            }
            if (!S.retry || S.retry.w !== wv) S.retry = { w: wv, n: 0 };
            const yes = retryAfterLoss(wv);
            ctx.retryAns = { w: wv, at: Date.now(), yes };
            if (!yes) await press("DOWN");          // Não
            await press("ACTION");
            return;
          }
          if (ph && ph.phaseName === "CheckSwitchPhase") {
            let t = -1, train = false;
            try { t = preSwitchTarget(ph.fieldIndex || 0); } catch (e) { console.warn(e); }
            if (t < 0) { try { t = trainTarget(ph.fieldIndex || 0); train = t >= 0; } catch (e) { console.warn(e); } }
            try {
              const fx = ph.fieldIndex || 0, nf = SCENE.currentBattle?.double ? 2 : 1;
              const pk = searchPick("pre" + fx, { type: "pre", target: t }, () => benchAlts(SCENE.getPlayerParty().map((p, i) => i).filter(i => i >= nf && !SCENE.getPlayerParty()[i].isFainted()), "pre").concat([{ a: { type: "pre", target: -1, name: "ninguém" }, v: 0.6 }]));
              if (pk && pk.target !== t) { t = pk.target; train = false; }
            } catch (e) { console.warn(e); }
            if (t >= 0) {
              ctx.switchTarget = t;
              const pn = SCENE.getPlayerParty()[t]?.name, en = SCENE.getEnemyField().find(e => e && !e.isFainted())?.name;
              log(train ? `Treino: ${pn} (nível ${SCENE.getPlayerParty()[t]?.level}) entra contra ${en} pra ganhar XP.` : `Troca grátis: ${pn} tem vantagem contra ${en}.`);
              await press("ACTION");                // Sim
            } else {
              await press("DOWN"); await press("ACTION"); // Não
            }
            return;
          }
        }
        ctx.lastConfirmAt = Date.now();
        await press("ACTION"); // "Sim"
        return;

      case "COMMAND": {
        if (await maybeCheckpoint()) return;
        if (!ctx.checkedTeam) {
          ctx.checkedTeam = true;
          const party = info()?.party || [];
          let hasTarget = party.some(isTarget);
        if (sceneOK()) { try { hasTarget = SCENE.getPlayerParty().some(p => isTarget({ name: p.species?.name || p.name }) || isTarget(p)); } catch {} }
        if (!hasTarget) {
            log("ATENÇÃO: o alvo não está no time desta run.");
            if (CONFIG.pararSeAlvoFaltando) { stopBot("Alvo fora do time."); return; }
          }
        }
        if (ctx.wave !== info()?.wave) { ctx.wave = info()?.wave; ctx.ballsThisWave = 0; ctx.statusTries = 0; ctx.delayed = {}; ctx.announced = false; ctx.unsafeLogged = false; ctx.catchLogged = false; ctx.riskyHits = 0; ctx.rareLogged = false; ctx.noBallLogged = false; ctx.hopelessLogged = false; ctx.leanLogged = false; ctx.fitLogged = false; ctx.stopCatchLogged = false; }
        const plan = srch().n > 0 ? null : catchPlan();             // numa nova tentativa o objetivo é só vencer
        if (plan) { const R = srch(); if (!R.acts.length || R.acts[R.acts.length - 1].k !== "ball") R.acts.push({ k: "ball", a: null }); }
        await press("UP"); await press("RIGHT"); await press("LEFT"); // garante cursor em "Lutar"
        if (plan && !ctx.announced) { ctx.announced = true; log(ctx.catchFill ? `${plan.name} é forte e tem vaga no time: vou tentar capturar.` : `Pokémon novo: ${plan.name}! Vou tentar capturar.`); }
        if (plan && plan.type === "ball") {
          // proteção geral: a mesma quantidade de bolas 3 vezes seguidas = o jogo está recusando a bola; para e luta
          const nb = SCENE.pokeballCounts?.[plan.ball], key = `${SCENE.currentBattle?.waveIndex}:${plan.ball}:${nb}`;
          ctx.ballSame = ctx.ballKey === key ? (ctx.ballSame || 0) + 1 : 1; ctx.ballKey = key;
          if (ctx.ballSame > 3) { ctx.noBallWave = SCENE.currentBattle?.waveIndex; log("O jogo não aceita bola aqui; desisto da captura e luto."); return; }
          ctx.wantBall = plan.ball;
          ctx.ballsThisWave++;
          log(`Jogando bola em ${plan.name} (chance ~${Math.round(plan.p * 100)}%).`);
          await press("RIGHT");                                     // "Bola"
        } else if (plan && plan.type === "move") {
          ctx.forceSlot = plan.slot;
        } else if (!plan && needSwitch()) {
          ctx.switchedWave = ctx.wave;
          log("O Pokémon em campo não consegue causar dano; trocando.");
          await press("DOWN");                                      // "Pokémon"
        } else if (!plan && sceneOK() && SCENE.currentBattle?.double) {
          let dp = null;
          try { const h = SCENE.ui.getHandler(); dp = doublesPlan(typeof h?.fieldIndex === "number" ? h.fieldIndex : 0); } catch (e) { console.warn(e); }
          if (dp && dp.type === "switch") { ctx.switchTarget = dp.target; await press("DOWN"); }   // "Pokémon"
          else if (dp) { ctx.forceSlot = dp.slot; ctx.wantTarget = dp.target; }
        } else if (!plan) {
          let bp = null;
          try { bp = battlePlan(); } catch (e) { console.warn(e); }
          if (bp && bp.type === "tera") {
            ctx.forceSlot = bp.slot;
            log(bp.why);
            try { SCENE.ui.getHandler().setCursor(4); } catch {}      // botão Tera (abre os golpes já com Tera)
            await sleep(200);
            await press("ACTION");
            return;
          } else if (bp && bp.type === "switch") {
            ctx.switchTarget = bp.target;
            log(bp.why);
            await press("DOWN");
          } else if (bp && bp.type === "move") {
            ctx.forceSlot = bp.slot;
            if (bp.why) log(bp.why);
          }
        }
        await press("ACTION");
        return;
      }

      case "FIGHT": {
        if (ctx.pendingSlot >= 0 && ctx.sameModeActs > 0) ctx.badSlots.add(ctx.pendingSlot); // golpe recusado (sem PP etc.)
        if (ctx.badSlots.size >= 4) { ctx.badSlots.clear(); await press("CANCEL"); return; }
        let slot = bestMoveSlot(ctx.badSlots);
        if (ctx.forceSlot >= 0 && !ctx.badSlots.has(ctx.forceSlot)) slot = ctx.forceSlot;
        ctx.forceSlot = -1;
        ctx.pendingSlot = slot;
        try {                                                     // lembra Future Sight lançado (não repetir enquanto não cair)
          const h = SCENE.ui.getHandler(), fi = typeof h?.fieldIndex === "number" ? h.fieldIndex : 0;
          const mv = SCENE.getPlayerField()[fi]?.getMoveset()[slot]?.getMove();
          if (mv?.hasAttr && mv.hasAttr("DelayedAttackAttr")) {
            const tgt = ctx.wantTarget >= 0 ? ctx.wantTarget : (SCENE.getEnemyField().find(x => x && !x.isFainted())?.getBattlerIndex?.() ?? 2);
            ctx.delayed = ctx.delayed || {}; ctx.delayed[tgt] = SCENE.currentBattle?.turn ?? 0;
          }
        } catch {}
        await press("UP"); await press("LEFT");
        if (slot % 2 === 1) await press("RIGHT");
        if (slot >= 2) await press("DOWN");
        await press("ACTION");
        return;
      }

      case "TARGET_SELECT":
        if (sceneOK() && ctx.wantTarget >= 0) {
          try {
            const h = SCENE.ui.getHandler();
            if (Array.isArray(h.targets) && h.targets.includes(ctx.wantTarget) && !h.isMultipleTargets) h.setCursor(ctx.wantTarget);
          } catch (e) { console.warn(e); }
          await sleep(150);
        }
        ctx.wantTarget = -1;
        await press("ACTION");
        return;

      case "BALL":
        if (ctx.wantBall >= 0 && ctx.sameModeActs === 0) {
          await sleep(300);
          // o menu lembra a última posição do cursor: posiciona direto na bola certa
          let placed = false;
          if (sceneOK()) {
            try {
              const h = SCENE.ui.getHandler();
              if ((SCENE.pokeballCounts || {})[ctx.wantBall] > 0 && typeof h?.setCursor === "function") { h.setCursor(ctx.wantBall); placed = true; }
              else if (typeof h?.cursor === "number") {
                const n = Object.keys(SCENE.pokeballCounts || {}).length + 1;        // + "Cancelar"
                await press("DOWN", ((ctx.wantBall - h.cursor) % n + n) % n); placed = true;
              }
            } catch (e) { console.warn(e); }
          }
          if (!placed) await press("DOWN", ctx.wantBall);
          ctx.lastBallAt = Date.now();
          await press("ACTION");
          ctx.wantBall = -1;
          return;
        }
        // Logo depois de jogar, a tela de bolas ainda aparece por um instante: não é falha, só espera.
        if (Date.now() - ctx.lastBallAt < 6000) { await sleep(400); return; }
        if (ctx.wantBall >= 0) { ctx.wantBall = -1; await press("CANCEL"); return; }  // tenta de novo no próximo turno
        ctx.ballsThisWave = CONFIG.maxBolasPorOnda; // abriu sem querer: desiste nesta onda
        ctx.ballFailWave = ctx.wave;
        await press("CANCEL");
        return;

      case "MODIFIER_SELECT": {
        await sleep(600);
        // nova tela de recompensas (onda nova): zera as tentativas
        { const w = info()?.wave || 0; if (ctx.rewardWave !== w) { ctx.rewardWave = w; ctx.rewardPicks = 0; ctx.shopTry = 0; ctx.shopCursor = 0; } }

        if (sceneOK() && ctx.winWave !== (info()?.wave || 0)) {
          ctx.winWave = info()?.wave || 0;
          let again = false; try { again = costlyWin(ctx.winWave); } catch (e) { console.warn(e); }
          if (again && load("sr", null)?.n !== srch().n) { again = false; log("Não consegui guardar a busca; fico com esta vitória."); }   // sem isso repetiria pra sempre
          if (again) { persist(); await sleep(1500); location.reload(); await sleep(60000); return; }
        }
        if (sceneOK() && CONFIG.redistribuirItens) { try { rebalanceItems(); } catch (e) { console.warn(e); } }
        if (sceneOK() && CONFIG.comprarNaLoja && ctx.shopTry === 0) {
          let did = false;
          try { did = await shopBuyOrReroll(); } catch (e) { console.warn(e); }
          if (did) return;
        }
        if (CONFIG.loja === "pular" || ctx.shopTry >= 3) {
          await press("CANCEL"); // pergunta "pular?" -> CONFIRM responde Sim
          return;
        }
        if (ctx.rewardPicks++ >= 6) {
          log("Nenhuma recompensa foi aceita depois de várias tentativas; pulando.");
          await press("CANCEL");
          return;
        }
        let t = ctx.shopTry;
        ctx.lastRewardId = "";
        if (CONFIG.loja === "melhor" && sceneOK()) {
          const order = shopOrder();
          if (order && order[ctx.shopTry]) {
            t = order[ctx.shopTry].i;
            ctx.lastRewardId = order[ctx.shopTry].id;
            ctx.lastRewardType = order[ctx.shopTry].type;
            ctx.fusePlan = order[ctx.shopTry].plan || null;
            ctx.mushPlan = order[ctx.shopTry].mush || null;
            if (ctx.mushPlan) log(`Memory Mushroom planejado: ${ctx.mushPlan.pn} reaprende ${ctx.mushPlan.mn}.`);
            if (ctx.fusePlan) log(`Fusão planejada: ${ctx.fusePlan.an} + ${ctx.fusePlan.bn} (atributos base ${ctx.fusePlan.bstA} -> ${ctx.fusePlan.bst}).`);
            log(`Recompensa escolhida: ${order[ctx.shopTry].id} (opção ${t + 1} de ${order.length})`);
          }
          try {
            const h = SCENE.ui.getHandler();
            if (typeof h.setRowCursor === "function") { if (h.rowCursor === 0 && h.cursor === 3) h.setCursor(0); h.setRowCursor(1); h.setCursor(t); ctx.shopCursor = t; }
            else if (typeof h.cursor === "number") ctx.shopCursor = h.cursor;
          } catch {}
        }
        if (t > ctx.shopCursor) await press("RIGHT", t - ctx.shopCursor);
        if (t < ctx.shopCursor) await press("LEFT", ctx.shopCursor - t);
        ctx.shopCursor = t;
        ctx.shopTry++;
        await press("ACTION");
        return;
      }

      case "PARTY":
        if (sceneOK()) {
          let done = false;
          try { done = await scenePartyAct(); } catch (e) { console.warn(e); }
          if (done) return;
        }
        if (ctx.sameModeActs > 0) {
          await press("CANCEL");
          await press("DOWN");
        }
        if (ctx.sameModeActs > 6) { await press("CANCEL"); await press("CANCEL"); return; }
        await press("ACTION");
        await sleep(350);
        if (getMode() === "PARTY") await press("ACTION");
        return;

      case "SUMMARY":
        if (ctx.inRun && Date.now() - ctx.lastConfirmAt < 15000 && CONFIG.aprenderGolpes && ctx.sameModeActs === 0) {
          let slot = null;
          if (sceneOK()) { try { slot = sceneLearnDecision(); } catch {} }
          if (slot === null) slot = weakestMoveSlot();
          await sleep(500);
          if (slot < 0) {
            log("Golpe novo não melhora o conjunto; não vou aprender.");
            await press("ACTION"); // cursor começa no golpe novo (posição 5) = não aprender
          } else {
            let nm = "", nw = "";
            try { nm = SCENE.ui.getHandler().pokemon.getMoveset()[slot].getMove().name; } catch {}
            try { nw = SCENE.ui.getHandler().newMove?.name || ""; } catch {}
            log(`Aprendendo ${nw || "golpe novo"} no lugar de ${nm || "slot " + (slot + 1)}.`);
            // o cursor começa no golpe novo (posição 5); Baixo volta pro 1º golpe
            await press("DOWN", slot + 1);
            await press("ACTION");
          }
        } else {
          await press("CANCEL");
        }
        return;

      case "MYSTERY_ENCOUNTER":
        if (sceneOK() && ctx.sameModeActs < 3) {
          let done = false;
          try { done = await sceneMysteryEncounter(); } catch (e) { console.warn(e); }
          if (done) return;
        }
        // fallthrough: modo antigo
      case "EVOLUTION_SCENE": // nunca CANCELAR aqui (cancelaria a evolução)
      case "EGG_HATCH_SCENE":
      case "MESSAGE":
        if (mode === "MYSTERY_ENCOUNTER" && ctx.sameModeActs > 1) await press("RIGHT");
        if (mode === "MYSTERY_ENCOUNTER" && ctx.sameModeActs > 3) await press("DOWN");
        await press("ACTION");
        return;

      case "EGG_HATCH_SUMMARY":
      case "MENU": case "MENU_OPTION_SELECT": case "SETTINGS_GENERAL": case "SETTINGS_DISPLAY":
      case "SETTINGS_AUDIO": case "ACHIEVEMENTS": case "GAME_STATS": case "EGG_LIST": case "EGG_GACHA":
      case "POKEDEX": case "POKEDEX_PAGE": case "POKEDEX_SCAN": case "RUN_HISTORY": case "RUN_INFO":
      case "RENAME_POKEMON": case "RENAME_RUN": case "CHALLENGE_SELECT":
        await press("CANCEL");
        return;

      case "LOGIN_OR_REGISTER":
      case "LOGIN_FORM":
        await handleLogin();
        return;

      case "UNAVAILABLE":
        await handleUnavailable();
        return;

      case "LOADING":
      case "":
        return;

      default:
        await press("ACTION");
    }
  }

  // ---------------- sessão / login ----------------
  async function handleLogin() {
    if (S.loginReloads < 2) {
      S.loginReloads++; persist();
      log(`Tela de login apareceu. Recarregando para tentar recuperar a sessão (${S.loginReloads}/2)...`);
      await sleep(rand(20000, 40000));
      location.reload();
      return;
    }
    stopBot("Sessão caiu: faça login de novo e aperte Iniciar.");
    alertUser();
  }
  async function handleUnavailable() {
    const waitMin = Math.min(30, 2 * Math.pow(2, S.unavailableReloads));
    S.unavailableReloads++; persist();
    log(`Servidor indisponível. Tentando de novo em ${waitMin} min.`);
    await sleep(waitMin * 60000);
    location.reload();
  }
  function alertUser() {
    try {
      const a = new AudioContext(); const o = a.createOscillator(); o.frequency.value = 880;
      o.connect(a.destination); o.start(); setTimeout(() => o.stop(), 600);
    } catch {}
    let on = false; const orig = document.title;
    const iv = setInterval(() => { document.title = (on = !on) ? "⚠ FARM BOT PAROU" : orig; if (S.running) { clearInterval(iv); document.title = orig; } }, 1000);
  }

  // ---------------- pausas, recarga, limite diário ----------------
  function scheduleSession() {
    S.sessionEndsAt = Date.now() + randMin(CONFIG.sessaoMinutos);
    S.breakEndsAt = 0;
    if (!S.nextReloadAt || S.nextReloadAt < Date.now()) S.nextReloadAt = Date.now() + randMin(CONFIG.recarregarMinutos);
    persist();
  }
  // Só chamado no menu de comando (ponto seguro: a run está salva no começo da onda).
  async function maybeCheckpoint() {
    const now = Date.now();
    if (S.activeMsToday > CONFIG.maxHorasPorDia * 3600000) {
      S.breakEndsAt = nextMidnight() + rand(0, 3600000) + 7 * 3600000; // volta de manhã
      persist();
      log("Limite diário atingido. Volto amanhã de manhã.");
      return true;
    }
    if (now > S.sessionEndsAt) {
      S.breakEndsAt = now + randMin(CONFIG.pausaMinutos);
      persist();
      log(`Pausa de descanso até ${new Date(S.breakEndsAt).toLocaleTimeString("pt-BR")}.`);
      return true;
    }
    if (now > S.nextReloadAt) {
      S.nextReloadAt = now + randMin(CONFIG.recarregarMinutos);
      persist();
      log("Recarregando a página (limpeza de memória).");
      await sleep(500);
      location.reload();
      return true;
    }
    return false;
  }
  function nextMidnight() { const d = new Date(); d.setHours(24, 0, 0, 0); return d.getTime(); }

  // ---------------- loop principal ----------------
  let lastMode = "";
  // v0.24.15: vigia de fora do loop. Se o loop parar de rodar (alguma espera que nunca termina), recarrega a página.
  setInterval(() => {
    try {
      if (!S.running || document.hidden || !ctx.loopTickAt) return;
      if (Date.now() - ctx.loopTickAt > 10 * 60000) { log("O bot parou de responder há 10 min; recarregando a página."); location.reload(); }
    } catch {}
  }, 60000);
  async function loop() {
    while (true) {
      ctx.loopTickAt = Date.now();
      await sleep(rand(CONFIG.atrasoMinMs, CONFIG.atrasoMaxMs));
      if (Math.random() < 0.02) await sleep(rand(2000, 6000)); // "distração" humana
      const now = Date.now();
      if (S.day !== today()) { S.day = today(); S.activeMsToday = 0; persist(); }
      renderPanel();
      const idle = () => { ctx.activeTickAt = now; ctx.lastProgress = now; };
      if (!S.running) { try { watchManual(); } catch (err) { console.warn(err); } idle(); continue; }
      ctx.man = null;                                    // bot jogando: a próxima pausa começa do zero
      if (ctx.busy) { idle(); continue; }
      if (document.hidden) {
        // v0.24.15 (log 22: 9 horas sem nenhuma linha no log): aba escondida = o jogo pausa; agora fica anotado
        if (!ctx.hiddenSince) ctx.hiddenSince = now;
        else if (now - ctx.hiddenSince > 5 * 60000 && !ctx.hiddenLogged) { ctx.hiddenLogged = true; log("A aba do jogo está escondida há 5 min (janela minimizada, coberta ou tela bloqueada): o jogo fica pausado até ela aparecer."); }
        idle(); continue;
      }
      if (ctx.hiddenSince) { if (ctx.hiddenLogged) log(`A aba voltou a aparecer depois de ${Math.round((now - ctx.hiddenSince) / 60000)} min escondida.`); ctx.hiddenSince = 0; ctx.hiddenLogged = false; }

      if (S.breakEndsAt) {
        if (now < S.breakEndsAt) { idle(); continue; }
        log("Fim da pausa, voltando.");
        scheduleSession();
      }
      S.activeMsToday += Math.min(5000, now - ctx.activeTickAt);
      ctx.activeTickAt = now;

      const mode = getMode();
      if (mode !== lastMode) { onModeChange(lastMode, mode); lastMode = mode; }
      if (mode !== "LOGIN_OR_REGISTER" && mode !== "LOGIN_FORM" && ctx.inRun && S.loginReloads) { S.loginReloads = 0; S.unavailableReloads = 0; persist(); }
      trackWave();

      // v0.24 (log 12, 17/12): depois de recarregar, o jogo não foi capturado ("Acesso ao jogo: limitado") e ficou 2h40 parado.
      // Sem acesso ao jogo por 4 min: recarrega de novo (até 3 vezes seguidas). Preso em LOADING por 10 min também recarrega.
      if (!sceneOK()) {
        if (!ctx.noSceneSince) ctx.noSceneSince = now;
        if (now - ctx.noSceneSince > 4 * 60000 && (S.sceneReloads || 0) < 3) {
          S.sceneReloads = (S.sceneReloads || 0) + 1; persist();
          log(`Sem acesso ao jogo há 4 min; recarregando a página (${S.sceneReloads}/3).`);
          await sleep(500); location.reload(); return;
        }
      } else { ctx.noSceneSince = 0; if (S.sceneReloads) { S.sceneReloads = 0; persist(); } }
      // vigia de travamento
      const stuck = now - ctx.lastProgress;
      if (mode === "LOADING" && stuck > 10 * 60000) { log("Preso carregando há 10 min. Recarregando."); location.reload(); return; }
      if (stuck > 6 * 60000 && mode !== "LOADING") {
        log(`Travado em ${mode} há 6 min. Recarregando.`);
        location.reload(); return;
      }
      if (stuck > 2 * 60000 && ctx.sameModeActs % 10 === 9 && mode !== "EVOLUTION_SCENE") {
        log(`Parece travado em ${mode}, tentando voltar.`);
        await press("CANCEL");
      }

      try { await act(mode); } catch (e) { log("Erro: " + e.message); }
      ctx.sameModeActs++;
    }
  }

  function startBot() {
    ctx.starterTries = 0;
    S.running = true; S.pauseReason = ""; S.loginReloads = 0;
    scheduleSession();
    log("Bot iniciado.");
    checkSettings();
  }
  function stopBot(reason) {
    S.running = false; S.pauseReason = reason || "Pausado.";
    persist();
    log("Bot parado: " + S.pauseReason);
  }

  // ---------------- checagem das configurações do jogo ----------------
  function checkSettings() {
    const warns = [];
    let found = null;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      try { const v = JSON.parse(localStorage.getItem(k)); if (v && v.general && "battleStyle" in v.general) { found = v; break; } } catch {}
    }
    if (!found) { log("Não consegui ler as configurações do jogo; confira manualmente (ver guia)."); return; }
    const g = found.general, d = found.display || {};
    if (g.battleStyle !== 1 && !sceneOK()) {
      // a cena do jogo ainda pode estar carregando: confere de novo daqui a pouco antes de avisar
      if (!checkSettings.retried) { checkSettings.retried = true; setTimeout(checkSettings, 30000); return; }
      warns.push("Estilo de Batalha deve ser 'Fixo' (o modo 'Alternar' só funciona com 'Acesso ao jogo: completo')");
    }
    if (!g.enableRetries && CONFIG.tentativasPorOnda > 0) warns.push("Ligue 'Habilitar Novas Tentativas' (o bot tenta a luta de novo quando o time cai)");
    if (g.gameSpeed !== undefined && g.gameSpeed < 5) warns.push("Velocidade do Jogo: use 'Turbo' (mais rápido)");
    if (d.shopCursorTarget !== undefined && d.shopCursorTarget !== 1) warns.push("Cursor da loja deve ficar em 'Recompensas'");
    if (warns.length) log("AVISO de configuração: " + warns.join(" | "));
    else log("Configurações do jogo OK.");
  }

  // ---------------- painel ----------------
  let panel;
  function buildPanel() {
    panel = document.createElement("div");
    panel.style.cssText = "position:fixed;top:8px;right:8px;z-index:99999;background:rgba(20,20,30,.88);color:#eee;font:12px/1.4 monospace;padding:8px 10px;border-radius:8px;width:300px;user-select:none";
    panel.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;cursor:pointer" id="fb-h"><b>🔥 Farm Bot <span style="font-weight:normal;opacity:.75">v${BOT_VERSION}</span></b><span id="fb-min">[–]</span></div>
      <div id="fb-body">
        <div id="fb-stats"></div>
        <div style="margin:6px 0;display:flex;gap:4px;flex-wrap:wrap">
          <button id="fb-toggle">Iniciar (F8)</button>
          <button id="fb-rec">Gravar time</button>
          <button id="fb-auto">Time: ?</button>
          <button id="fb-reset">Zerar contadores</button>
          <button id="fb-dl">Baixar log</button>
          <button id="fb-exp">Exportar config</button>
          <button id="fb-news">Novidades</button>
        </div>
        <div id="fb-news-box" style="display:none;border:1px solid #556;border-radius:6px;padding:6px;margin-bottom:6px">
          <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:4px">
            <button data-news="1">Hoje</button><button data-news="7">7 dias</button><button data-news="0">Tudo</button>
            <button id="fb-news-dl">Baixar</button><button id="fb-news-x">Fechar</button>
          </div>
          <div id="fb-news-text" style="max-height:220px;overflow:auto;font-size:11px;white-space:pre-wrap"></div>
        </div>
        <div id="fb-log" style="max-height:120px;overflow:auto;font-size:11px;color:#bbb;white-space:pre-wrap"></div>
      </div>`;
    document.body.appendChild(panel);
    try { placarFromLog(); } catch (e) { console.warn(e); }
    panel.querySelectorAll("button").forEach(b => b.style.cssText = "font:11px monospace;padding:2px 6px;cursor:pointer");
    panel.querySelector("#fb-toggle").onclick = () => { S.running ? stopBot("Pausado por você.") : startBot(); };
    panel.querySelector("#fb-rec").onclick = () => startRecording();
    panel.querySelector("#fb-auto").onclick = () => { save("autoTeam", !autoTeamOn()); log(autoTeamOn() ? "Time automático ligado: o bot monta o time sozinho." : "Time automático desligado: usa o time gravado."); };
    panel.querySelector("#fb-reset").onclick = () => {
      if (!confirm("Zerar contadores do bot?")) return;
      Object.assign(S, { runs: 0, wins: 0, placar: null, waves: 0, bestWave: 0, friendship: 0, vouchersPlus: 0, vouchersPremium: 0 });
      persist(); log("Contadores zerados.");
    };
    const newsBox = panel.querySelector("#fb-news-box");
    panel.querySelector("#fb-news").onclick = () => {
      if (newsBox.style.display !== "none") { newsBox.style.display = "none"; return; }
      try { dexCheck(); } catch (e) { console.warn(e); }
      newsBox.style.display = ""; renderNews(); save("newsSeen", Date.now());
    };
    panel.querySelector("#fb-news-x").onclick = () => { newsBox.style.display = "none"; };
    panel.querySelectorAll("[data-news]").forEach(b => { b.onclick = () => { newsDays = +b.dataset.news; renderNews(); }; });
    panel.querySelector("#fb-news-dl").onclick = () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([newsText()], { type: "text/plain" }));
      a.download = "pokerogue-novidades.txt"; a.click();
    };
    panel.querySelector("#fb-dl").onclick = () => {
      const a = document.createElement("a");
      // v0.23: o arquivo leva também os relatórios das últimas mortes (ficam guardados mesmo quando o log gira)
      const reps = load("deaths", []);
      const extra = reps.length ? ["", "===== RELATÓRIOS DAS ÚLTIMAS MORTES =====", ...reps.flatMap(r => [
        `--- ${r.at} | onda ${r.wave} (${r.kind}) | ${r.money} | nível ${r.gap ? r.gap.me + " x " + r.gap.en : "?"}`,
        `Causa provável: ${r.cause}`, `Quem derrubou: ${r.top || "?"}`, `Time: ${r.team}`, `Inimigo: ${r.enemy}`, ...r.plays.map(x => "  " + x)])] : [];
      a.href = URL.createObjectURL(new Blob([logLines.concat(extra).join("\n")], { type: "text/plain" }));
      a.download = "pokerogue-farmbot-log.txt"; a.click();
    };
    // Leva o time gravado, os contadores e as configurações do jogo pro servidor (arquivo bot-state.json)
    panel.querySelector("#fb-exp").onclick = () => {
      const out = {};
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if ((k.startsWith(LS) && k !== LS + "log") || ["settings", "tutorials", "seenDialogues"].includes(k)) out[k] = localStorage.getItem(k);
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 1)], { type: "application/json" }));
      a.download = "bot-state.json"; a.click();
      log(`Config exportada (${Object.keys(out).length} itens). Mande o bot-state.json pro servidor.`);
    };
    panel.querySelector("#fb-h").onclick = () => {
      const b = panel.querySelector("#fb-body"); const hide = b.style.display !== "none";
      b.style.display = hide ? "none" : ""; panel.querySelector("#fb-min").textContent = hide ? "[+]" : "[–]";
    };
    // impede que cliques no painel virem teclas pro jogo
    ["keydown", "keyup"].forEach(t => panel.addEventListener(t, e => e.stopPropagation()));
  }
  let lastRender = 0;
  function placarHtml() {
    const wins = S.wins || 0, p = S.placar;
    const rate = S.runs ? `${(100 * wins / S.runs).toFixed(1).replace(".", ",").replace(",0", "")}% (${wins} de ${S.runs})` : "-";
    const last = p ? (p.last.win ? "✅ ganhou" : `❌ perdeu na onda ${p.last.w}`) : "-";
    return `Win rate: <b>${rate}</b><br>Última run: ${last} | Sequência: <b>${p ? p.seq : 0}</b> 🏆`;
  }
  function renderPanel() {
    if (!panel || Date.now() - lastRender < 400) return;
    lastRender = Date.now();
    const gi = info();
    const cap = friendshipCap();
    const status = !S.running ? `⏸ ${S.pauseReason || "Parado"}`
      : document.hidden ? "⚠ Aba escondida: o jogo fica parado!"
      : S.breakEndsAt && Date.now() < S.breakEndsAt ? `☕ Descansando até ${new Date(S.breakEndsAt).toLocaleTimeString("pt-BR")}`
      : "▶ Rodando";
    try { panel.querySelector("#fb-auto").textContent = autoTeamOn() ? "Time: automático" : "Time: gravado"; } catch {}
    panel.querySelector("#fb-stats").innerHTML = `
      ${status}<br>
      Tela: ${getMode() || "-"} | Onda: ${gi?.wave ?? "-"}<br>
      Acesso ao jogo: ${sceneOK() ? "completo ✔" : "limitado (sem tipos)"} | Time: ${autoTeamOn() ? "automático" : ((load("teamRec", null) || []).length ? "gravado" : "NÃO gravado")}<br>
      Runs: ${S.runs} | Ondas: ${S.waves} | Recorde: ${S.bestWave}<br>
      ${placarHtml()}<br>
      Doces (estim.): <b>${Math.floor(S.friendship / cap)}</b> (+${S.friendship % cap}/${cap})<br>
      Vouchers (estim.): Plus ${S.vouchersPlus} | Premium ${S.vouchersPremium}<br>
      Hoje: ${(S.activeMsToday / 3600000).toFixed(1)}h de ${CONFIG.maxHorasPorDia}h`;
    try {                                                                      // quantas novidades desde a última vez que o relatório foi aberto
      const seen = load("newsSeen", 0), k = load("dexNews", []).filter(f => f.t > seen).length;
      panel.querySelector("#fb-news").textContent = k ? `Novidades (${k})` : "Novidades";
    } catch {}
    panel.querySelector("#fb-toggle").textContent = S.running ? "Pausar (F8)" : "Iniciar (F8)";
    panel.querySelector("#fb-log").textContent = logLines.slice(-12).reverse().join("\n");
  }

  // ---------------- teclado do usuário ----------------
  window.addEventListener("keydown", e => {
    if (e.__farmbot || !e.isTrusted) return;
    if (recording && e.key !== "F8") { recordKey(e); return; }
    if (e.key === "F8") { e.preventDefault(); S.running ? stopBot("Pausado por você.") : startBot(); return; }
    if (CONFIG.pausarAoTeclar && S.running) stopBot("Você apertou uma tecla.");
  }, true);

  // controle pelo executor do servidor (servidor/runner.js)
  window.__farmbot = { start: () => { if (!S.running) startBot(); }, stop: r => stopBot(r), state: () => S, mode: getMode, sceneOK: () => sceneOK() };

  // ---------------- início ----------------
  function init() {
    if (!document.getElementById("touchControls")) { setTimeout(init, 1000); return; }
    buildPanel();
    log((S.running ? "Página carregada, continuando o farm." : "Bot carregado. Aperte Iniciar ou F8.") + ` (v${BOT_VERSION})`);
    if (S.running) { if (!S.sessionEndsAt) scheduleSession(); checkSettings(); }
    loop();
  }
  init();
})();
