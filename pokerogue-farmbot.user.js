// ==UserScript==
// @name         PokéRogue Farm Bot (doces + vouchers)
// @namespace    leo.pokerogue.farmbot
// @version      0.21.1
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
    taxaRara: 25,                    // taxa de captura <= isso (ou lendário/mítico) = raro: joga todas as bolas, nunca derrota antes
    masterBallEmLendario: true,
    redistribuirItens: true,
    usarFusao: true,                 // usa DNA Splicer quando uma fusão deixa o time mais forte (o alvo nunca é consumido)
    capturarShiny: true,             // shiny (ou variante de cor) que ainda não temos conta como raro
    montarTimeBalanceado: true,      // troca membros do time pensando em cobertura de tipos e fraquezas, não só força
    pesoSorte: 0.1,                  // quanto cada ponto de sorte (shiny) pesa ao decidir o time (0 = ignora a sorte)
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
  };
  // =====================================================================

  const MOVES = {"pound":[40,100,"NOR"],"karate chop":[50,100,"FIG"],"double slap":[15,85,"NOR"],"comet punch":[18,85,"NOR"],"mega punch":[80,85,"NOR"],"pay day":[40,100,"NOR"],"fire punch":[75,100,"FIR"],"ice punch":[75,100,"ICE"],"thunder punch":[75,100,"ELE"],"scratch":[40,100,"NOR"],"vise grip":[55,100,"NOR"],"guillotine":[250,30,"NOR"],"razor wind":[40,100,"NOR"],"cut":[50,95,"NOR"],"gust":[40,100,"FLY"],"wing attack":[60,100,"FLY"],"fly":[45,95,"FLY"],"bind":[15,85,"NOR"],"slam":[80,75,"NOR"],"vine whip":[45,100,"GRA"],"stomp":[65,100,"NOR"],"double kick":[30,100,"FIG"],"mega kick":[120,75,"NOR"],"jump kick":[100,95,"FIG"],"rolling kick":[60,85,"FIG"],"headbutt":[70,100,"NOR"],"horn attack":[65,100,"NOR"],"fury attack":[15,85,"NOR"],"horn drill":[250,30,"NOR"],"tackle":[40,100,"NOR"],"body slam":[85,100,"NOR"],"wrap":[15,90,"NOR"],"take down":[90,85,"NOR"],"thrash":[96,100,"NOR"],"double-edge":[120,100,"NOR"],"poison sting":[15,100,"POI"],"twineedle":[25,100,"BUG"],"pin missile":[25,95,"BUG"],"bite":[60,100,"DAR"],"sonic boom":[60,90,"NOR"],"acid":[40,100,"POI"],"ember":[40,100,"FIR"],"flamethrower":[90,100,"FIR"],"water gun":[40,100,"WAT"],"hydro pump":[110,80,"WAT"],"surf":[90,100,"WAT"],"ice beam":[90,100,"ICE"],"blizzard":[110,70,"ICE"],"psybeam":[65,100,"PSY"],"bubble beam":[65,100,"WAT"],"aurora beam":[65,100,"ICE"],"hyper beam":[75,90,"NOR"],"peck":[35,100,"FLY"],"drill peck":[80,100,"FLY"],"submission":[80,80,"FIG"],"low kick":[60,100,"FIG"],"counter":[60,100,"FIG"],"seismic toss":[60,100,"FIG"],"strength":[80,100,"NOR"],"absorb":[20,100,"GRA"],"mega drain":[40,100,"GRA"],"razor leaf":[55,95,"GRA"],"solar beam":[60,100,"GRA"],"petal dance":[96,100,"GRA"],"dragon rage":[60,100,"DRA"],"fire spin":[35,85,"FIR"],"thunder shock":[40,100,"ELE"],"thunderbolt":[90,100,"ELE"],"thunder":[110,70,"ELE"],"rock throw":[50,90,"ROC"],"earthquake":[100,100,"GRO"],"fissure":[250,30,"GRO"],"dig":[40,100,"GRO"],"confusion":[50,100,"PSY"],"psychic":[90,100,"PSY"],"quick attack":[40,100,"NOR"],"rage":[20,100,"NOR"],"night shade":[60,100,"GHO"],"bide":[60,100,"NOR"],"self-destruct":[0,100,"NOR"],"egg bomb":[100,75,"NOR"],"lick":[30,100,"GHO"],"smog":[30,70,"POI"],"sludge":[65,100,"POI"],"bone club":[65,85,"GRO"],"fire blast":[110,85,"FIR"],"waterfall":[80,100,"WAT"],"clamp":[35,85,"WAT"],"swift":[60,100,"NOR"],"skull bash":[65,100,"NOR"],"spike cannon":[20,100,"NOR"],"constrict":[10,100,"NOR"],"high jump kick":[130,90,"FIG"],"dream eater":[0,100,"PSY"],"barrage":[15,85,"NOR"],"leech life":[80,100,"BUG"],"sky attack":[70,90,"FLY"],"bubble":[40,100,"WAT"],"dizzy punch":[70,100,"NOR"],"psywave":[60,100,"PSY"],"crabhammer":[100,95,"WAT"],"explosion":[0,100,"NOR"],"fury swipes":[18,80,"NOR"],"bonemerang":[50,90,"GRO"],"rock slide":[75,95,"ROC"],"hyper fang":[80,90,"NOR"],"tri attack":[80,100,"NOR"],"super fang":[60,90,"NOR"],"slash":[80,100,"NOR"],"struggle":[0,100,"NOR"],"triple kick":[10,90,"FIG"],"thief":[60,100,"DAR"],"flame wheel":[60,100,"FIR"],"snore":[0,100,"NOR"],"flail":[60,100,"NOR"],"aeroblast":[100,95,"FLY"],"reversal":[60,100,"FIG"],"powder snow":[40,100,"ICE"],"mach punch":[40,100,"FIG"],"feint attack":[60,100,"DAR"],"sludge bomb":[90,100,"POI"],"mud-slap":[20,100,"GRO"],"octazooka":[65,85,"WAT"],"zap cannon":[120,50,"ELE"],"icy wind":[55,95,"ICE"],"bone rush":[30,90,"GRO"],"outrage":[96,100,"DRA"],"giga drain":[75,100,"GRA"],"rollout":[30,90,"ROC"],"false swipe":[40,100,"NOR"],"spark":[65,100,"ELE"],"fury cutter":[40,95,"BUG"],"steel wing":[70,100,"STE"],"return":[60,100,"NOR"],"present":[60,90,"NOR"],"frustration":[60,100,"NOR"],"sacred fire":[100,95,"FIR"],"magnitude":[60,100,"GRO"],"dynamic punch":[100,50,"FIG"],"megahorn":[120,85,"BUG"],"dragon breath":[60,100,"DRA"],"pursuit":[40,100,"DAR"],"rapid spin":[50,100,"NOR"],"iron tail":[100,75,"STE"],"metal claw":[50,95,"STE"],"vital throw":[70,100,"FIG"],"hidden power":[60,100,"NOR"],"cross chop":[100,80,"FIG"],"twister":[40,100,"DRA"],"crunch":[80,100,"DAR"],"mirror coat":[60,100,"PSY"],"extreme speed":[80,100,"NOR"],"ancient power":[60,100,"ROC"],"shadow ball":[80,100,"GHO"],"future sight":[120,100,"PSY"],"rock smash":[40,100,"FIG"],"whirlpool":[35,85,"WAT"],"beat up":[60,100,"DAR"],"fake out":[0,100,"NOR"],"uproar":[90,100,"NOR"],"spit up":[0,100,"NOR"],"heat wave":[95,90,"FIR"],"facade":[70,100,"NOR"],"focus punch":[45,100,"FIG"],"smelling salts":[70,100,"NOR"],"superpower":[120,100,"FIG"],"revenge":[60,100,"FIG"],"brick break":[75,100,"FIG"],"knock off":[65,100,"DAR"],"endeavor":[60,100,"NOR"],"eruption":[150,100,"FIR"],"secret power":[70,100,"NOR"],"dive":[40,100,"WAT"],"arm thrust":[15,100,"FIG"],"luster purge":[95,100,"PSY"],"mist ball":[95,100,"PSY"],"blaze kick":[85,90,"FIR"],"ice ball":[30,90,"ICE"],"needle arm":[60,100,"GRA"],"hyper voice":[90,100,"NOR"],"poison fang":[50,100,"POI"],"crush claw":[75,95,"NOR"],"blast burn":[75,90,"FIR"],"hydro cannon":[75,90,"WAT"],"meteor mash":[90,90,"STE"],"astonish":[30,100,"GHO"],"weather ball":[50,100,"NOR"],"air cutter":[60,95,"FLY"],"overheat":[130,90,"FIR"],"rock tomb":[60,95,"ROC"],"silver wind":[60,100,"BUG"],"water spout":[150,100,"WAT"],"signal beam":[75,100,"BUG"],"shadow punch":[60,100,"GHO"],"extrasensory":[80,100,"PSY"],"sky uppercut":[85,90,"FIG"],"sand tomb":[35,85,"GRO"],"sheer cold":[250,30,"ICE"],"muddy water":[90,85,"WAT"],"bullet seed":[25,100,"GRA"],"aerial ace":[60,100,"FLY"],"icicle spear":[25,100,"ICE"],"dragon claw":[80,100,"DRA"],"frenzy plant":[75,90,"GRA"],"bounce":[42,85,"FLY"],"mud shot":[55,95,"GRO"],"poison tail":[50,100,"POI"],"covet":[60,100,"NOR"],"volt tackle":[120,100,"ELE"],"magical leaf":[60,100,"GRA"],"leaf blade":[90,100,"GRA"],"rock blast":[25,90,"ROC"],"shock wave":[60,100,"ELE"],"water pulse":[60,100,"WAT"],"doom desire":[140,100,"STE"],"psycho boost":[140,90,"PSY"],"wake-up slap":[70,100,"FIG"],"hammer arm":[100,90,"FIG"],"gyro ball":[60,100,"STE"],"brine":[65,100,"WAT"],"natural gift":[0,100,"NOR"],"feint":[30,100,"NOR"],"pluck":[60,100,"FLY"],"metal burst":[60,100,"STE"],"u-turn":[70,100,"BUG"],"close combat":[120,100,"FIG"],"payback":[50,100,"DAR"],"assurance":[60,100,"DAR"],"fling":[0,100,"DAR"],"trump card":[60,100,"NOR"],"wring out":[60,100,"NOR"],"punishment":[60,100,"DAR"],"last resort":[0,100,"NOR"],"sucker punch":[42,100,"DAR"],"flare blitz":[120,100,"FIR"],"force palm":[60,100,"FIG"],"aura sphere":[80,100,"FIG"],"poison jab":[80,100,"POI"],"dark pulse":[80,100,"DAR"],"night slash":[70,100,"DAR"],"aqua tail":[90,90,"WAT"],"seed bomb":[80,100,"GRA"],"air slash":[75,95,"FLY"],"x-scissor":[80,100,"BUG"],"bug buzz":[90,100,"BUG"],"dragon pulse":[85,100,"DRA"],"dragon rush":[100,75,"DRA"],"power gem":[80,100,"ROC"],"drain punch":[75,100,"FIG"],"vacuum wave":[40,100,"FIG"],"focus blast":[120,70,"FIG"],"energy ball":[90,100,"GRA"],"brave bird":[120,100,"FLY"],"earth power":[90,100,"GRO"],"giga impact":[75,90,"NOR"],"bullet punch":[40,100,"STE"],"avalanche":[60,100,"ICE"],"ice shard":[40,100,"ICE"],"shadow claw":[70,100,"GHO"],"thunder fang":[65,95,"ELE"],"ice fang":[65,95,"ICE"],"fire fang":[65,95,"FIR"],"shadow sneak":[40,100,"GHO"],"mud bomb":[65,85,"GRO"],"psycho cut":[70,100,"PSY"],"zen headbutt":[80,90,"PSY"],"mirror shot":[65,85,"STE"],"flash cannon":[80,100,"STE"],"rock climb":[90,85,"NOR"],"draco meteor":[130,90,"DRA"],"discharge":[80,100,"ELE"],"lava plume":[80,100,"FIR"],"leaf storm":[130,90,"GRA"],"power whip":[120,85,"GRA"],"rock wrecker":[75,90,"ROC"],"cross poison":[70,100,"POI"],"gunk shot":[120,80,"POI"],"iron head":[80,100,"STE"],"magnet bomb":[60,100,"STE"],"stone edge":[100,80,"ROC"],"grass knot":[60,100,"GRA"],"chatter":[65,100,"FLY"],"judgment":[100,100,"NOR"],"bug bite":[60,100,"BUG"],"charge beam":[50,90,"ELE"],"wood hammer":[120,100,"GRA"],"aqua jet":[40,100,"WAT"],"attack order":[90,100,"BUG"],"head smash":[150,80,"ROC"],"double hit":[35,90,"NOR"],"roar of time":[75,90,"DRA"],"spacial rend":[100,95,"DRA"],"crush grip":[60,100,"NOR"],"magma storm":[100,75,"FIR"],"seed flare":[120,85,"GRA"],"ominous wind":[60,100,"GHO"],"shadow force":[60,100,"GHO"],"psyshock":[80,100,"PSY"],"venoshock":[65,100,"POI"],"smack down":[50,100,"ROC"],"storm throw":[60,100,"FIG"],"flame burst":[70,100,"FIR"],"sludge wave":[95,100,"POI"],"heavy slam":[60,100,"STE"],"synchronoise":[0,100,"PSY"],"electro ball":[60,100,"ELE"],"flame charge":[50,100,"FIR"],"low sweep":[65,100,"FIG"],"acid spray":[40,100,"POI"],"foul play":[95,100,"DAR"],"round":[60,100,"NOR"],"echoed voice":[40,100,"NOR"],"chip away":[70,100,"NOR"],"clear smog":[50,100,"POI"],"stored power":[20,100,"PSY"],"scald":[80,100,"WAT"],"hex":[65,100,"GHO"],"sky drop":[30,100,"FLY"],"circle throw":[60,90,"FIG"],"incinerate":[60,100,"FIR"],"acrobatics":[55,100,"FLY"],"retaliate":[70,100,"NOR"],"final gambit":[0,100,"FIG"],"inferno":[100,50,"FIR"],"water pledge":[80,100,"WAT"],"fire pledge":[80,100,"FIR"],"grass pledge":[80,100,"GRA"],"volt switch":[70,100,"ELE"],"struggle bug":[50,100,"BUG"],"bulldoze":[60,100,"GRO"],"frost breath":[60,100,"ICE"],"dragon tail":[60,90,"DRA"],"electroweb":[55,95,"ELE"],"wild charge":[90,100,"ELE"],"drill run":[80,95,"GRO"],"dual chop":[40,90,"DRA"],"heart stamp":[60,100,"PSY"],"horn leech":[75,100,"GRA"],"sacred sword":[90,100,"FIG"],"razor shell":[75,95,"WAT"],"heat crash":[60,100,"FIR"],"leaf tornado":[65,90,"GRA"],"steamroller":[65,100,"BUG"],"night daze":[90,95,"DAR"],"psystrike":[100,100,"PSY"],"tail slap":[25,85,"NOR"],"hurricane":[110,70,"FLY"],"head charge":[120,100,"NOR"],"gear grind":[60,90,"STE"],"searing shot":[100,100,"FIR"],"techno blast":[120,100,"NOR"],"relic song":[75,100,"NOR"],"secret sword":[85,100,"FIG"],"glaciate":[65,95,"ICE"],"bolt strike":[130,85,"ELE"],"blue flare":[130,85,"FIR"],"fiery dance":[80,100,"FIR"],"freeze shock":[70,90,"ICE"],"ice burn":[70,90,"ICE"],"snarl":[55,95,"DAR"],"icicle crash":[85,90,"ICE"],"v-create":[180,95,"FIR"],"fusion flare":[100,100,"FIR"],"fusion bolt":[100,100,"ELE"],"flying press":[100,95,"FIG"],"belch":[0,90,"POI"],"fell stinger":[50,100,"BUG"],"phantom force":[45,100,"GHO"],"parabolic charge":[65,100,"ELE"],"petal blizzard":[90,100,"GRA"],"freeze-dry":[70,100,"ICE"],"disarming voice":[40,100,"FAI"],"draining kiss":[50,100,"FAI"],"play rough":[90,90,"FAI"],"fairy wind":[40,100,"FAI"],"moonblast":[95,100,"FAI"],"boomburst":[140,100,"NOR"],"diamond storm":[100,95,"ROC"],"steam eruption":[110,95,"WAT"],"hyperspace hole":[80,100,"PSY"],"water shuriken":[15,100,"WAT"],"mystical fire":[75,100,"FIR"],"dazzling gleam":[80,100,"FAI"],"nuzzle":[20,100,"ELE"],"hold back":[40,100,"NOR"],"infestation":[20,100,"BUG"],"power-up punch":[40,100,"FIG"],"oblivion wing":[80,100,"FLY"],"thousand arrows":[90,100,"GRO"],"thousand waves":[90,100,"GRO"],"land’s wrath":[90,100,"GRO"],"light of ruin":[140,90,"FAI"],"origin pulse":[110,85,"WAT"],"precipice blades":[120,85,"GRO"],"dragon ascent":[120,100,"FLY"],"hyperspace fury":[100,100,"DAR"],"breakneck blitz":[60,100,"NOR"],"all-out pummeling":[60,100,"FIG"],"supersonic skystrike":[60,100,"FLY"],"acid downpour":[60,100,"POI"],"tectonic rage":[60,100,"GRO"],"continental crush":[60,100,"ROC"],"savage spin-out":[60,100,"BUG"],"never-ending nightmare":[60,100,"GHO"],"corkscrew crash":[60,100,"STE"],"inferno overdrive":[60,100,"FIR"],"hydro vortex":[60,100,"WAT"],"bloom doom":[60,100,"GRA"],"gigavolt havoc":[60,100,"ELE"],"shattered psyche":[60,100,"PSY"],"subzero slammer":[60,100,"ICE"],"devastating drake":[60,100,"DRA"],"black hole eclipse":[60,100,"DAR"],"twinkle tackle":[60,100,"FAI"],"catastropika":[210,100,"ELE"],"first impression":[30,100,"BUG"],"spirit shackle":[90,100,"GHO"],"darkest lariat":[85,100,"DAR"],"sparkling aria":[90,100,"WAT"],"ice hammer":[100,90,"ICE"],"high horsepower":[95,95,"GRO"],"solar blade":[62,100,"GRA"],"leafage":[40,100,"GRA"],"throat chop":[80,100,"DAR"],"pollen puff":[90,100,"BUG"],"anchor shot":[90,100,"STE"],"lunge":[80,100,"BUG"],"fire lash":[90,100,"FIR"],"power trip":[20,100,"DAR"],"burn up":[130,100,"FIR"],"smart strike":[70,100,"STE"],"revelation dance":[100,100,"NOR"],"core enforcer":[100,100,"DRA"],"trop kick":[85,100,"GRA"],"beak blast":[120,100,"FLY"],"clanging scales":[110,100,"DRA"],"dragon hammer":[100,100,"DRA"],"brutal swing":[60,100,"DAR"],"sinister arrow raid":[180,100,"GHO"],"malicious moonsault":[180,100,"DAR"],"oceanic operetta":[195,100,"WAT"],"guardian of alola":[60,100,"FAI"],"soul-stealing 7-star strike":[195,100,"GHO"],"stoked sparksurfer":[175,100,"ELE"],"pulverizing pancake":[210,100,"NOR"],"genesis supernova":[185,100,"PSY"],"shell trap":[150,100,"FIR"],"fleur cannon":[130,90,"FAI"],"psychic fangs":[85,100,"PSY"],"stomping tantrum":[75,100,"GRO"],"shadow bone":[85,100,"GHO"],"accelerock":[40,100,"ROC"],"liquidation":[85,100,"WAT"],"prismatic laser":[80,100,"PSY"],"spectral thief":[90,100,"GHO"],"sunsteel strike":[100,100,"STE"],"moongeist beam":[100,100,"GHO"],"zing zap":[80,100,"ELE"],"nature’s madness":[60,90,"FAI"],"multi-attack":[120,100,"NOR"],"10,000,000 volt thunderbolt":[195,100,"ELE"],"mind blown":[45,100,"FIR"],"plasma fists":[100,100,"ELE"],"photon geyser":[100,100,"PSY"],"light that burns the sky":[200,100,"PSY"],"searing sunraze smash":[200,100,"STE"],"menacing moonraze maelstrom":[200,100,"GHO"],"let’s snuggle forever":[190,100,"FAI"],"splintered stormshards":[190,100,"ROC"],"clangorous soulblaze":[185,100,"DRA"],"zippy zap":[50,100,"ELE"],"splishy splash":[90,100,"WAT"],"floaty fall":[90,95,"FLY"],"pika papow":[60,100,"ELE"],"bouncy bubble":[60,100,"WAT"],"buzzy buzz":[60,100,"ELE"],"sizzly slide":[60,100,"FIR"],"glitzy glow":[80,95,"PSY"],"baddy bad":[80,95,"DAR"],"sappy seed":[100,90,"GRA"],"freezy frost":[100,90,"ICE"],"sparkly swirl":[120,85,"FAI"],"veevee volley":[60,100,"NOR"],"double iron bash":[60,100,"STE"],"dynamax cannon":[100,100,"DRA"],"snipe shot":[85,100,"WAT"],"jaw lock":[80,100,"DAR"],"dragon darts":[50,100,"DRA"],"bolt beak":[80,100,"ELE"],"fishious rend":[80,100,"WAT"],"max flare":[10,100,"FIR"],"max flutterby":[10,100,"BUG"],"max lightning":[10,100,"ELE"],"max strike":[10,100,"NOR"],"max knuckle":[10,100,"FIG"],"max phantasm":[10,100,"GHO"],"max hailstorm":[10,100,"ICE"],"max ooze":[10,100,"POI"],"max geyser":[10,100,"WAT"],"max airstream":[10,100,"FLY"],"max starfall":[10,100,"FAI"],"max wyrmwind":[10,100,"DRA"],"max mindstorm":[10,100,"PSY"],"max rockfall":[10,100,"ROC"],"max quake":[10,100,"GRO"],"max darkness":[10,100,"DAR"],"max overgrowth":[10,100,"GRA"],"max steelspike":[10,100,"STE"],"body press":[80,100,"FIG"],"drum beating":[80,100,"GRA"],"snap trap":[35,100,"STE"],"pyro ball":[120,90,"FIR"],"behemoth blade":[100,100,"STE"],"behemoth bash":[100,100,"STE"],"aura wheel":[110,100,"ELE"],"breaking swipe":[60,100,"DRA"],"branch poke":[40,100,"GRA"],"overdrive":[80,100,"ELE"],"apple acid":[90,100,"GRA"],"grav apple":[90,100,"GRA"],"spirit break":[75,100,"FAI"],"strange steam":[90,95,"FAI"],"false surrender":[80,100,"DAR"],"meteor assault":[85,100,"FIG"],"eternabeam":[80,90,"DRA"],"steel beam":[42,95,"STE"],"expanding force":[80,100,"PSY"],"steel roller":[130,100,"STE"],"scale shot":[25,90,"DRA"],"meteor beam":[60,90,"ROC"],"shell side arm":[90,100,"POI"],"misty explosion":[0,100,"FAI"],"grassy glide":[55,100,"GRA"],"rising voltage":[70,100,"ELE"],"terrain pulse":[50,100,"NOR"],"skitter smack":[70,90,"BUG"],"burning jealousy":[70,100,"FIR"],"lash out":[75,100,"DAR"],"poltergeist":[110,90,"GHO"],"flip turn":[60,100,"WAT"],"triple axel":[20,90,"ICE"],"dual wingbeat":[40,90,"FLY"],"scorching sands":[70,100,"GRO"],"wicked blow":[75,100,"DAR"],"surging strikes":[25,100,"WAT"],"thunder cage":[80,90,"ELE"],"dragon energy":[150,100,"DRA"],"freezing glare":[90,100,"PSY"],"fiery wrath":[90,100,"DAR"],"thunderous kick":[90,100,"FIG"],"glacial lance":[120,100,"ICE"],"astral barrage":[110,100,"GHO"],"eerie spell":[80,100,"PSY"],"dire claw":[80,100,"POI"],"psyshield bash":[90,90,"PSY"],"stone axe":[65,90,"ROC"],"springtide storm":[100,80,"FAI"],"mystical power":[70,90,"PSY"],"raging fury":[120,100,"FIR"],"wave crash":[120,100,"WAT"],"chloroblast":[150,95,"GRA"],"mountain gale":[120,85,"ICE"],"headlong rush":[120,100,"GRO"],"barb barrage":[60,100,"POI"],"esper wing":[80,100,"PSY"],"bitter malice":[75,100,"GHO"],"triple arrows":[90,100,"FIG"],"infernal parade":[65,100,"GHO"],"ceaseless edge":[65,90,"DAR"],"bleakwind storm":[100,80,"FLY"],"wildbolt storm":[100,80,"ELE"],"sandsear storm":[100,80,"GRO"],"g-max wildfire":[10,100,"FIR"],"g-max befuddle":[10,100,"BUG"],"g-max volt crash":[10,100,"ELE"],"g-max gold rush":[10,100,"NOR"],"g-max chi strike":[10,100,"FIG"],"g-max terror":[10,100,"GHO"],"g-max resonance":[10,100,"ICE"],"g-max cuddle":[10,100,"NOR"],"g-max replenish":[10,100,"NOR"],"g-max malodor":[10,100,"POI"],"g-max stonesurge":[10,100,"WAT"],"g-max wind rage":[10,100,"FLY"],"g-max stun shock":[10,100,"ELE"],"g-max finale":[10,100,"FAI"],"g-max depletion":[10,100,"DRA"],"g-max gravitas":[10,100,"PSY"],"g-max volcalith":[10,100,"ROC"],"g-max sandblast":[10,100,"GRO"],"g-max snooze":[10,100,"DAR"],"g-max tartness":[10,100,"GRA"],"g-max sweetness":[10,100,"GRA"],"g-max smite":[10,100,"FAI"],"g-max steelsurge":[10,100,"STE"],"g-max meltdown":[10,100,"STE"],"g-max foam burst":[10,100,"WAT"],"g-max centiferno":[10,100,"FIR"],"g-max vine lash":[10,100,"GRA"],"g-max cannonade":[10,100,"WAT"],"g-max drum solo":[10,100,"GRA"],"g-max fireball":[10,100,"FIR"],"g-max hydrosnipe":[10,100,"WAT"],"g-max one blow":[10,100,"DAR"],"g-max rapid flow":[10,100,"WAT"],"tera blast":[80,100,"NOR"],"axe kick":[120,90,"FIG"],"last respects":[50,100,"GHO"],"lumina crash":[80,100,"PSY"],"order up":[80,100,"DRA"],"jet punch":[60,100,"WAT"],"spin out":[100,100,"STE"],"population bomb":[20,90,"NOR"],"ice spinner":[80,100,"ICE"],"glaive rush":[120,100,"DRA"],"salt cure":[40,100,"ROC"],"triple dive":[35,95,"WAT"],"mortal spin":[30,100,"POI"],"kowtow cleave":[85,100,"DAR"],"flower trick":[70,100,"GRA"],"torch song":[80,100,"FIR"],"aqua step":[80,100,"WAT"],"raging bull":[90,100,"NOR"],"make it rain":[120,95,"STE"],"psyblade":[80,100,"PSY"],"hydro steam":[80,100,"WAT"],"ruination":[60,90,"DAR"],"collision course":[100,100,"FIG"],"electro drift":[100,100,"ELE"],"pounce":[50,100,"BUG"],"trailblaze":[50,100,"GRA"],"chilling water":[50,100,"WAT"],"hyper drill":[120,100,"NOR"],"twin beam":[40,100,"PSY"],"rage fist":[50,100,"GHO"],"armor cannon":[120,100,"FIR"],"bitter blade":[90,100,"FIR"],"double shock":[120,100,"ELE"],"gigaton hammer":[160,100,"STE"],"comeuppance":[60,100,"DAR"],"aqua cutter":[70,100,"WAT"],"blazing torque":[80,100,"FIR"],"wicked torque":[80,100,"DAR"],"noxious torque":[100,100,"POI"],"combat torque":[100,100,"FIG"],"magical torque":[100,100,"FAI"],"blood moon":[130,100,"NOR"],"matcha gotcha":[80,90,"GRA"],"syrup bomb":[60,90,"GRA"],"ivy cudgel":[100,100,"GRA"],"electro shot":[65,100,"ELE"],"tera starstorm":[120,100,"NOR"],"fickle beam":[80,100,"DRA"],"thunderclap":[70,100,"ELE"],"mighty cleave":[95,100,"ROC"],"tachyon cutter":[50,100,"STE"],"hard press":[60,100,"STE"],"alluring voice":[80,100,"FAI"],"temper flare":[75,100,"FIR"],"supercell slam":[100,95,"ELE"],"psychic noise":[75,100,"PSY"],"upper hand":[65,100,"FIG"],"malignant chain":[100,100,"POI"],"nihil light":[100,100,"DRA"]}
;

  const KEY = {
    UP: [38, "ArrowUp"], DOWN: [40, "ArrowDown"], LEFT: [37, "ArrowLeft"], RIGHT: [39, "ArrowRight"],
    ACTION: [32, " ", "Space"], CANCEL: [8, "Backspace"], SUBMIT: [13, "Enter"], STATS: [67, "c", "KeyC"],
  };

  // ---------------- estado persistente ----------------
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
  function evalMove(pokemon, mv, enemies) {
    if (!mv || mv.category === 2) return 0; // golpe de status
    if (/\(N\)\s*$/.test(mv.name || "")) return 0; // golpe marcado (N) = não funciona no jogo
    let power = mv.power > 0 ? mv.power : 60;
    const t = MOVES[(mv.name || "").toLowerCase()];
    if (t) power = t[0]; // aplica penalidades (recarga, carregar turno, autodestruição...)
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
    for (let i = 0; i < cur.length; i++) {
      const v = setValue(cur.map((m, j) => (j === i ? newMove : m)));
      if (v > bestV + 0.5) { bestV = v; bestI = i; }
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
      for (const mv of moves) {
        const v = evalMove(pokemon, mv, []);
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

  function onModeChange(from, to) {
    ctx.prevMode = from;
    ctx.modeSince = Date.now();
    ctx.sameModeActs = 0;
    ctx.lastProgress = Date.now();
    if (!["OPTION_SELECT", "CONFIRM", "MESSAGE"].includes(to)) ctx.lastMainMode = to;
    if (to === "COMMAND") ctx.inRun = true;
    if (to === "TITLE") {
      if (ctx.inRun) {
        S.runs++; persist();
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
    let money = ""; try { money = `₽${SCENE.money}`; } catch {}
    log(`RESUMO: morreu na onda ${ctx.lastWave} (${kind}). Quem mais derrubou: ${top || "?"}. ${gap}. Dinheiro ${money}.`);
    S.history = (S.history || []).concat([{ w: ctx.lastWave, cat, k: kind, top: Object.keys(by)[0] || "?", gap: ctx.lvGap || null }]).slice(-30);
    persist();
    const h = S.history;
    if (h.length >= 3) {
      const avg = Math.round(h.reduce((a, x) => a + x.w, 0) / h.length);
      const cats = {}; for (const x of h) cats[x.cat] = (cats[x.cat] || 0) + 1;
      const under = h.filter(x => x.gap && x.gap.me < x.gap.en).length;
      const buckets = {}; for (const x of h) { const b = `${Math.floor(x.w / 25) * 25}-${Math.floor(x.w / 25) * 25 + 24}`; buckets[b] = (buckets[b] || 0) + 1; }
      log(`HISTÓRICO (${h.length} runs): onda média ${avg}, melhor ${Math.max(...h.map(x => x.w))}. Mortes por tipo: ${Object.entries(cats).map(([k, v]) => `${k} ${v}`).join(", ")}. Por faixa: ${Object.entries(buckets).sort((a, b) => parseInt(a[0]) - parseInt(b[0])).map(([k, v]) => `${k}: ${v}`).join(", ")}. Time com nível menor que o inimigo em ${under} de ${h.length}.`);
    }
    ctx.runFaints = [];
  }

  const pkDesc = p => `${p.name} Nv.${p.level} ${p.hp}/${p.getMaxHp()}`;
  function trackWave() {
    const gi = info();
    if (!gi || !ctx.inRun) return;
    const w = gi.wave || 0;
    if (sceneOK()) {
      try {
        const wv = SCENE.currentBattle?.waveIndex;
        if (wv && wv !== ctx.loggedWave) {
          ctx.loggedWave = wv;
          const b = SCENE.currentBattle;
          const en = SCENE.getEnemyParty().map(pkDesc).join(", ");
          const kind = b.trainer ? `treinador ${b.trainer.config?.name || b.trainer.name || ""}` : (b.battleType === 3 ? "encontro misterioso" : "selvagem");
          ctx.lastTeam = SCENE.getPlayerParty().map(pkDesc).join(", ");
          ctx.lastKind = kind; ctx.lastBoss = SCENE.getEnemyParty().some(p => p.isBoss && p.isBoss());
          try { const ep = SCENE.getEnemyParty(), pp = SCENE.getPlayerParty().filter(p => !p.isFainted()); ctx.lvGap = { me: Math.round(pp.reduce((a, p) => a + p.level, 0) / Math.max(1, pp.length)), en: Math.round(ep.reduce((a, p) => a + p.level, 0) / Math.max(1, ep.length)) }; } catch {}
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
  function simDamage(e, pokemon, mv, roll) {
    // golpe de crítico garantido (Flower Trick, Wicked Blow, Surging Strikes...): simula já com crítico
    let crit = false; try { crit = !!mv.hasAttr && mv.hasAttr("CritOnlyAttr"); } catch {}
    if (roll === undefined) { let pl = false; try { pl = !!(e.isPlayer && e.isPlayer()); } catch {} roll = pl ? 1 : 0.9; }
    try { const r = e.getAttackDamage({ source: pokemon, move: mv, simulated: true, isCritical: crit }); return r && !r.cancelled ? Math.floor((r.damage || 0) * roll) * hitsOf(pokemon, mv) : 0; } catch { return null; }
  }
  // Efeito extra do golpe (lido dos atributos do próprio golpe, vale pra golpes exclusivos também):
  // chance de status/flinch, dreno de vida, recuo, crítico alto, golpes que se sacrificam, ataque atrasado...
  function fxMult(me, e, mv, dmg, kos) {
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
  function teamScore(team) {
    let pow = 0; const atkTypes = new Set();
    for (const p of team) {
      pow += statSum(p);
      try { for (const pm of p.getMoveset()) { const mv = pm?.getMove(); if (mv && mv.category !== 2 && mv.power > 0) atkTypes.add(mv.type); } } catch {}
    }
    let cov = 0;
    for (let d = 0; d < 18; d++) if ([...atkTypes].some(a => TYPE_CHART[a] && effVs(a, [d]) > 1)) cov++;
    let stacked = 0, resist = 0;
    for (let a = 0; a < 18; a++) {
      let weak = 0, res = 0;
      for (const p of team) { const e2 = effVs(a, typesOf(p)); if (e2 > 1) weak++; else if (e2 < 1) res++; }
      if (weak >= 3) stacked += weak - 2;
      if (res > 0) resist++;
    }
    // Pra o Eternatus: ter Aço e Fada no time
    const eter = (team.some(p => typesOf(p).includes(T.STEEL)) ? 0.03 : 0) + (team.some(p => typesOf(p).includes(T.FAIRY)) ? 0.03 : 0);
    return pow * (1 + 0.25 * cov / 18 + 0.1 * resist / 18 - 0.04 * stacked + eter);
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
    if (owned && (!CONFIG.completarTime || wave < CONFIG.timeEnxutoAteOnda)) return { ok: false, why: "já temos e o time ainda está na fase enxuta" };
    const avg = alive.reduce((a, p) => a + statSum(p), 0) / alive.length;
    const early = wave < CONFIG.timeEnxutoAteOnda;
    if (statSum(e) < avg * (early ? 0.95 : 0.85)) return { ok: false, why: `fraco (${statSum(e)} x média ${Math.round(avg)})` };
    const per = t => teamScore(t) / t.length;
    const before = per(alive), after = per(alive.concat([e]));
    const need = early ? 1.0 : 0.9;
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
      const base = sc(party);
      let bestI = -1, bestV = base * 1.05;                      // só troca se o time melhorar 5%+
      party.forEach((p, i) => {
        if (!CONFIG.focoEmVencer && (isTarget(p) || isTarget({ name: p.species?.name }))) return;
        const v = sc(party.map((q, j) => (j === i ? c : q)));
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
      const mv = pm?.getMove(); if (!mv || mv.category === 2) continue;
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
  function threatOf(attacker, defender) {
    let best = 0;
    for (const pm of attacker.getMoveset()) {
      const mv = pm?.getMove(); if (!mv || mv.category === 2) continue;
      const d = simDamage(defender, attacker, mv);
      if (d !== null) best = Math.max(best, d * (mv.accuracy > 0 ? mv.accuracy / 100 : 1));
    }
    return best;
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
    const die = th > 0 ? Math.ceil(hp / th) : 99;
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
    let best = -1, bestM = cur + 2 + (buffed >= 2 ? 3 : 0);    // só troca se for bem melhor
    SCENE.getPlayerParty().forEach((p, i) => {
      if (i === fi || p.isFainted() || p.isOnField?.()) return;
      const m = matchup(p, e, true);
      if (m > 0 && m >= bestM) { bestM = m; best = i; }
    });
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
        if (!mv || mv.category === 2 || (mv.power || 0) < 60) return;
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

  function battlePlan() {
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
      try { log(`  ${e.name} deve usar ${et.top.mv.name} (~${Math.round(et.top.p * 100)}%)${et.pKo > 0 ? `; chance de me derrubar ${Math.round(et.pKo * 100)}%` : ""}.`); } catch {}
    }
    const tKill = best.dmg > 0 ? Math.ceil(e.hp / best.dmg) : 99;
    let tDie = threat > 0 ? Math.ceil(me.hp / threat) : 99;
    if (recharging(e)) tDie += 1;                                  // Hyper Beam/Eternabeam: o inimigo perde o próximo turno
    const ePh = eternaPhase(e);
    if (ePh && ctx.eternaLogged !== ePh) { ctx.eternaLogged = ePh; log(ePh === 1 ? "Chefe final, fase 1: sono/paralisia e buffs com segurança (os buffs continuam na fase 2)." : "Chefe final, fase 2 (Eternamax): bater forte e rápido, ele rouba itens a cada turno."); }
    let eMove = null; try { eMove = withTera(e, () => threatMove(e, me))?.mv || null; } catch {}
    const faster = movesFirst(me, best.mv, e, eMove);
    const winning = faster ? tKill <= tDie : tKill < tDie;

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
    if (!sacrifice && !winning && (tDie <= 1 || (regen && tDie <= 2)) && ctx.swCount < maxSw) {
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
    for (const c of cand) c.d = c.mv.category === 2 ? 0 : (simDamage(tgt, e, c.mv, 1) || 0) * (c.mv.accuracy > 0 ? 1 : 1);
    if (cand.length === 1) return [{ ...cand[0], p: 1, ko: cand[0].d >= tgt.hp }];
    const ko = cand.filter(c => c.mv.category !== 2 && c.d >= tgt.hp);
    if (ko.length) cand = ko;
    for (const c of cand) {
      let sc = 0;
      try { sc = c.mv.getUserBenefitScore(e, tgt, c.mv) + c.mv.getTargetBenefitScore(e, tgt, c.mv); } catch { sc = c.d; }
      if (!Number.isFinite(sc)) sc = 0;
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
    const off = Math.max(0, st(1)) + Math.max(0, st(3)) + Math.max(0, st(5));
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
  const PROTECT_IDS = new Set([182, 197, 596, 588, 661, 884, 940, 792]);          // Protect, Detect, Spiky Shield, King's Shield...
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
  function doublesPlan(fi) {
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
    const threats = enemies.map(e => { try { return withTera(e, () => threatOf(e, me)) || 0; } catch { return 0; } });
    const maxIn = Math.max(0, ...threats), sumIn = threats.reduce((a, b) => a + b, 0);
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
    RARE_CANDY: 30, RARER_CANDY: 35, EVOLUTION_ITEM: 30, RARE_EVOLUTION_ITEM: 30, MEGA_BRACELET: 35,
    ATTACK_TYPE_BOOSTER: 25, BASE_STAT_BOOSTER: 25, SPECIES_STAT_BOOSTER: 15, EVIOLITE: 10,
    SOOTHE_BELL: 5, CATCHING_CHARM: 20, SHINY_CHARM: 20, ABILITY_CHARM: 10, GOLDEN_PUNCH: 15,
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
        const nextKey = isKeyWave(wave + 1);
        if (/REVIVE|SACRED_ASH/.test(id)) sc += fainted ? 50 : (nextKey ? 10 : -15);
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
        if (CONFIG.focoEmVencer && /^VOUCHER|CANDY_JAR|SHINY_CHARM|CATCHING_CHARM/.test(id)) sc -= /^VOUCHER/.test(id) ? 45 : 15;
        // começo da run: XP vale ouro (log 9: Exp Share só na onda 42 → time 3 níveis abaixo no líder da 50)
        if (wave < 60 && /^(EXP_SHARE|EXP_CHARM|SUPER_EXP_CHARM|LUCKY_EGG|GOLDEN_EGG|RARE_CANDY|RARER_CANDY)$/.test(id)) sc += wave < 50 ? 25 : 15;
        // Rare Candy ignora o limite de nível: com o time travado no limite, é o único jeito de subir antes da luta
        if (/^(RARE_CANDY|RARER_CANDY)$/.test(id)) {
          try { const cap = SCENE.getMaxExpLevel(); if (party.some(p => !p.isFainted() && p.level >= cap)) sc += 10; } catch {}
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
    const nextKey = isKeyWave(wave + 1) || (wave >= 100 && KEY_WAVES.has(wave + 2));
    const fainted = party.some(p => p.isFainted());
    // muito dinheiro sobrando (log 13/12: chegou na onda 195 com ₽75 mil parado): cura mais cedo e faz mais reroll
    const rich = money > Math.max(reviveCost, 500) * 10;
    const hurt = party.some(p => !p.isFainted() && p.hp < p.getMaxHp() * (nextKey || rich ? 0.8 : 0.5));
    const statused = party.some(p => !p.isFainted() && p.status?.effect);
    let buy = null, why = "";
    if (ctx.shopBuys < 4) {
      // Revive comum (metade da vida) custa bem menos; Max Revive só antes de luta importante ou com dinheiro sobrando
      if (!buy && fainted) { buy = find(nextKey || money > reviveCost * 6 ? ["MAX_REVIVE", "REVIVE", "SACRED_ASH"] : ["REVIVE", "MAX_REVIVE", "SACRED_ASH"]); why = "reviver quem desmaiou"; }
      // poção: em onda comum guarda dinheiro pra um Revive; antes de luta importante gasta o que precisar
      if (!buy && hurt) {
        // a poção mais barata que cura quase tudo do mais machucado; senão a que mais cura
        const keep = nextKey ? 0 : reserve;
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
      const list = Object.keys(sc).map(Number).sort((a, b) => sc[b] - sc[a]);
      if ((mode === 0 || mode === 2) && ctx.switchTarget >= 0 && list.includes(ctx.switchTarget)) {
        const t = ctx.switchTarget; ctx.switchTarget = -1;
        return [t, ...list.filter(i => i !== t)];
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
      return idx.filter(i => party[i].isFainted()).sort((a, b) => rv(b) - rv(a)).concat(idx);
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
      const capped = alive.filter(i => lvl(i) >= cap);
      order = capped.length ? byPower(capped).concat(alive.filter(i => lvl(i) < cap).sort((a, b) => lvl(a) - lvl(b)))
                            : alive.slice().sort((a, b) => lvl(a) - lvl(b));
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
    if (ctx.sameModeActs === 0) ctx.partyTried = new Set();
    if (h.optionsMode) { await press("CANCEL"); await sleep(250); }  // fecha menu aberto de tentativa anterior
    const cands = [...new Set(partyCandidates())].filter(i => !ctx.partyTried.has(i));
    if (!cands.length) {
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
        if (ctx.starterTries >= 1) {
          stopBot("Não consegui montar o time. Grave o time de novo (botão 'Gravar time').");
          return;
        }
        await buildTeam();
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
          if (ph && ph.phaseName === "CheckSwitchPhase") {
            let t = -1, train = false;
            try { t = preSwitchTarget(ph.fieldIndex || 0); } catch (e) { console.warn(e); }
            if (t < 0) { try { t = trainTarget(ph.fieldIndex || 0); train = t >= 0; } catch (e) { console.warn(e); } }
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
        const plan = catchPlan();
        await press("UP"); await press("RIGHT"); await press("LEFT"); // garante cursor em "Lutar"
        if (plan && !ctx.announced) { ctx.announced = true; log(ctx.catchFill ? `${plan.name} é forte e tem vaga no time: vou tentar capturar.` : `Pokémon novo: ${plan.name}! Vou tentar capturar.`); }
        if (plan && plan.type === "ball") {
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
          if (dp) { ctx.forceSlot = dp.slot; ctx.wantTarget = dp.target; }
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
            if (typeof h.setRowCursor === "function") { h.setRowCursor(1); h.setCursor(t); ctx.shopCursor = t; }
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
            let nm = "";
            try { nm = SCENE.ui.getHandler().pokemon.getMoveset()[slot].getMove().name; } catch {}
            log(`Aprendendo golpe novo no lugar de ${nm || "slot " + (slot + 1)}.`);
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
  async function loop() {
    while (true) {
      await sleep(rand(CONFIG.atrasoMinMs, CONFIG.atrasoMaxMs));
      if (Math.random() < 0.02) await sleep(rand(2000, 6000)); // "distração" humana
      const now = Date.now();
      if (S.day !== today()) { S.day = today(); S.activeMsToday = 0; persist(); }
      renderPanel();
      const idle = () => { ctx.activeTickAt = now; ctx.lastProgress = now; };
      if (!S.running || ctx.busy) { idle(); continue; }
      if (document.hidden) { idle(); continue; }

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

      // vigia de travamento
      const stuck = now - ctx.lastProgress;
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
    if (g.enableRetries) warns.push("'Habilitar Novas Tentativas' deve estar Desligado");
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
      <div style="display:flex;justify-content:space-between;align-items:center;cursor:pointer" id="fb-h"><b>🔥 Farm Bot</b><span id="fb-min">[–]</span></div>
      <div id="fb-body">
        <div id="fb-stats"></div>
        <div style="margin:6px 0;display:flex;gap:4px;flex-wrap:wrap">
          <button id="fb-toggle">Iniciar (F8)</button>
          <button id="fb-rec">Gravar time</button>
          <button id="fb-reset">Zerar contadores</button>
          <button id="fb-dl">Baixar log</button>
          <button id="fb-exp">Exportar config</button>
        </div>
        <div id="fb-log" style="max-height:120px;overflow:auto;font-size:11px;color:#bbb;white-space:pre-wrap"></div>
      </div>`;
    document.body.appendChild(panel);
    panel.querySelectorAll("button").forEach(b => b.style.cssText = "font:11px monospace;padding:2px 6px;cursor:pointer");
    panel.querySelector("#fb-toggle").onclick = () => { S.running ? stopBot("Pausado por você.") : startBot(); };
    panel.querySelector("#fb-rec").onclick = () => startRecording();
    panel.querySelector("#fb-reset").onclick = () => {
      if (!confirm("Zerar contadores do bot?")) return;
      Object.assign(S, { runs: 0, waves: 0, bestWave: 0, friendship: 0, vouchersPlus: 0, vouchersPremium: 0 });
      persist(); log("Contadores zerados.");
    };
    panel.querySelector("#fb-dl").onclick = () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([logLines.join("\n")], { type: "text/plain" }));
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
  function renderPanel() {
    if (!panel || Date.now() - lastRender < 400) return;
    lastRender = Date.now();
    const gi = info();
    const cap = friendshipCap();
    const status = !S.running ? `⏸ ${S.pauseReason || "Parado"}`
      : document.hidden ? "⚠ Aba escondida: o jogo fica parado!"
      : S.breakEndsAt && Date.now() < S.breakEndsAt ? `☕ Descansando até ${new Date(S.breakEndsAt).toLocaleTimeString("pt-BR")}`
      : "▶ Rodando";
    panel.querySelector("#fb-stats").innerHTML = `
      ${status}<br>
      Tela: ${getMode() || "-"} | Onda: ${gi?.wave ?? "-"}<br>
      Acesso ao jogo: ${sceneOK() ? "completo ✔" : "limitado (sem tipos)"} | Time gravado: ${(load("teamRec", null) || []).length ? "sim" : "NÃO"}<br>
      Runs: ${S.runs} | Ondas: ${S.waves} | Recorde: ${S.bestWave}<br>
      Doces (estim.): <b>${Math.floor(S.friendship / cap)}</b> (+${S.friendship % cap}/${cap})<br>
      Vouchers (estim.): Plus ${S.vouchersPlus} | Premium ${S.vouchersPremium}<br>
      Hoje: ${(S.activeMsToday / 3600000).toFixed(1)}h de ${CONFIG.maxHorasPorDia}h`;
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
    log(S.running ? "Página carregada, continuando o farm." : "Bot carregado. Aperte Iniciar ou F8.");
    if (S.running) { if (!S.sessionEndsAt) scheduleSession(); checkSettings(); }
    loop();
  }
  init();
})();
