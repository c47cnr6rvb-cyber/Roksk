/* 비바리움 키퍼 — 종(Species) 정의
   각 종의 색·체형·머리 구조·사육 파라미터를 담는다. (오리지널 디자인, 실물 해부 기준) */
(function () {
  const BV = (window.BV = window.BV || {});

  BV.SPECIES = {
    blue_insularis: {
      id: 'blue_insularis', order: 1,
      name: '블루 인술라리스', en: 'Blue Insularis (Trimeresurus insularis)',
      tag: '교목성 • 시그니처 청록 비늘',
      desc: '인도네시아 소순다 열도의 보석. 청록빛 도마 비늘과 삼각형 독사 머리, 황금빛 세로 동공이 특징이에요.',
      tip: '공기 중 습도를 70~80%로 유지하고, 나뭇가지 위 바스킹 자리를 좋아해요. 탈피 전에는 다루지 마세요.',
      nickname: '루미',
      palette: {
        dorsal: '#12b7cf', dorsal2: '#0a86a8', flank: '#0f84ac', belly: '#d5eef0',
        pattern: '#0a4f69', pattern2: '#2157cf', fleck: '#a9f5f8', outline: '#062f40',
        eyeIris: '#ff9a2a', tongue: '#0c141e'
      },
      head: { type: 'viper', len: 0.96, width: 1.58, height: 0.8, brow: true, pits: 'loreal', eye: 1.02, pupil: 'slit' },
      body: { girth: 0.0255, tailFrac: 0.24, neck: 0.78, taper: 0.5, gloss: 0.14, bump: 0.040, scale: 'keeled' },
      growth: { hatchCm: 22, adultCm: 72, startG: 4, adultG: 95, feedEvery: 420, growthPerShed: 1.09 },
      prey: [['pinky', '핑키', 3], ['fuzzy', '퍼지', 6], ['mouse', '성체 마우스', 14]],
      arboreal: true, startle: 'scoil',
      temp: { warm: 30.5, cool: 25.0, humid: 78 },
      iridescence: 0.22, chinFleck: 0
    },
    corn: {
      id: 'corn', order: 2,
      name: '콘스네이크', en: 'Corn Snake (Pantherophis guttatus)',
      tag: '지상성 • 사교적 초보 추천',
      desc: '주황빛 몸에 짙은 안장 무늬가 선명한 콜루브리드. 성격이 온순하고 손을 잘 타요. 놀라면 꼬리를 짤랑거려요.',
      tip: '적응력이 좋아 온습도 관리가 쉬워요. 놀랐을 때는 잠시 기다렸다가 다시 다뤄 주세요.',
      nickname: '탄',
      palette: {
        dorsal: '#de7a2c', dorsal2: '#c45a1c', flank: '#e59a52', belly: '#f2e3c4',
        pattern: '#5a2116', pattern2: '#7c3320', fleck: '#fbe7c0', outline: '#1a0c08',
        eyeIris: '#b4522a', tongue: '#7a1414'
      },
      head: { type: 'colubrid', len: 1.0, width: 0.96, height: 0.86, brow: false, pits: 'none', eye: 1.0, pupil: 'round' },
      body: { girth: 0.017, tailFrac: 0.2, neck: 0.86, taper: 0.55, gloss: 0.24, bump: 0.024, scale: 'smooth' },
      growth: { hatchCm: 25, adultCm: 115, startG: 5, adultG: 320, feedEvery: 480, growthPerShed: 1.085 },
      prey: [['pinky', '핑키', 3], ['fuzzy', '퍼지', 7], ['mouse', '성체 마우스', 18]],
      arboreal: false, startle: 'rattle',
      temp: { warm: 29.5, cool: 24.5, humid: 60 },
      iridescence: 0.05, chinFleck: 0
    },
    ball_python: {
      id: 'ball_python', order: 3,
      name: '볼파이톤', en: 'Ball Python (Python regius)',
      tag: '지상성 • 온순한 코일러',
      desc: '초콜릿빛 바탕에 황금빛 ' + "'에일리언 헤드'" + ' 무늬. 겁이 나면 공처럼 꼭 말려 들어가요.',
      tip: '낮에는 은신처에서 쉬는 걸 좋아해요. 은신처가 따뜻하고 안정적이면 잘 먹어요.',
      nickname: '모카',
      palette: {
        dorsal: '#3b2417', dorsal2: '#28160e', flank: '#4b2f1c', belly: '#ead9b6',
        pattern: '#c8944e', pattern2: '#e0b06a', fleck: '#d8ac68', outline: '#120a06',
        eyeIris: '#8a6428', tongue: '#151018'
      },
      head: { type: 'python', len: 0.95, width: 1.26, height: 0.86, brow: true, pits: 'labial', eye: 0.9, pupil: 'slit' },
      body: { girth: 0.036, tailFrac: 0.14, neck: 0.86, taper: 0.52, gloss: 0.2, bump: 0.03, scale: 'smooth' },
      growth: { hatchCm: 28, adultCm: 105, startG: 55, adultG: 1500, feedEvery: 600, growthPerShed: 1.075 },
      prey: [['fuzzy', '퍼지', 7], ['mouse', '성체 마우스', 22], ['rat', '작은 랫', 45]],
      arboreal: false, startle: 'ball',
      temp: { warm: 31.0, cool: 26.0, humid: 62 },
      iridescence: 0.08, chinFleck: 0
    },
    hognose: {
      id: 'hognose', order: 4,
      name: '웨스턴 호그노즈', en: 'Western Hognose (Heterodon nasicus)',
      tag: '지상성 • 파묻기 장인',
      desc: '들어 올려진 삽 모양 주둥이로 흙을 파헤쳐요. 겁이 나면 배를 보이며 연극처럼 죽은 척을 한답니다.',
      tip: '파묻을 수 있는 부드러운 바닥재를 좋아해요. 모프(클래식·알비노·아나콘다)를 골라 키워 보세요.',
      nickname: '도토리',
      palette: {
        dorsal: '#b8915c', dorsal2: '#9a7648', flank: '#c9a26c', belly: '#2c2824',
        pattern: '#4a2f1a', pattern2: '#6a4a2a', fleck: '#e2c894', outline: '#1a1008',
        eyeIris: '#8a6a2a', tongue: '#141018'
      },
      morphs: {
        classic: { name: '클래식', palette: {} },
        albino: {
          name: '알비노',
          palette: {
            dorsal: '#f2d98e', dorsal2: '#e0c070', flank: '#f6e2a8', belly: '#f8ebd2',
            pattern: '#e0a05a', pattern2: '#f0bc78', fleck: '#fff2cc', outline: '#a86830',
            eyeIris: '#e05050', tongue: '#c98a8a'
          }
        },
        anaconda: {
          name: '아나콘다',
          palette: {
            dorsal: '#97916c', dorsal2: '#7a7454', flank: '#a29c78', belly: '#b7b3a2',
            pattern: '#4d4832', pattern2: '#625c40', fleck: '#d0caa4', outline: '#26231a',
            eyeIris: '#8a7a3a', tongue: '#2a2228'
          }
        }
      },
      head: { type: 'hognose', len: 1.0, width: 1.02, height: 0.88, brow: false, pits: 'none', eye: 0.9, pupil: 'round' },
      body: { girth: 0.03, tailFrac: 0.12, neck: 0.8, taper: 0.5, gloss: 0.34, bump: 0.055, scale: 'rough' },
      growth: { hatchCm: 18, adultCm: 56, startG: 3, adultG: 62, feedEvery: 420, growthPerShed: 1.08 },
      prey: [['pinky', '핑키', 3], ['fuzzy', '퍼지', 6], ['mouse', '성체 마우스', 14]],
      arboreal: false, startle: 'playdead',
      temp: { warm: 30.0, cool: 24.0, humid: 45 },
      iridescence: 0.03, chinFleck: 0
    },
    kingsnake: {
      id: 'kingsnake', order: 5,
      name: '블랙 킹스네이크', en: 'Mexican Black Kingsnake (Lampropeltis getula nigrita)',
      tag: '지상성 • 흑옥 광택',
      desc: '온몸이 옻칠한 듯 검고, 조명 아래에서 푸른 보랏빛 광택이 흘러요. 턱의 작은 흰 점은 탈피할수록 옅어져요.',
      tip: '습한 곳은 피하고 마른 바스킹 자리를 좋아해요. 놀라면 빠르게 몸을 숨기거나 냄새를 남겨요.',
      nickname: '제이드',
      palette: {
        dorsal: '#0a0a0d', dorsal2: '#111117', flank: '#16161d', belly: '#26262e',
        pattern: '#1c2030', pattern2: '#343a68', fleck: '#3a4a88', outline: '#000000',
        eyeIris: '#3c3742', tongue: '#1a1420'
      },
      head: { type: 'colubrid', len: 1.0, width: 0.93, height: 0.84, brow: false, pits: 'none', eye: 1.0, pupil: 'round' },
      body: { girth: 0.018, tailFrac: 0.2, neck: 0.86, taper: 0.55, gloss: 0.06, bump: 0.020, scale: 'smooth' },
      growth: { hatchCm: 25, adultCm: 95, startG: 5, adultG: 180, feedEvery: 480, growthPerShed: 1.085 },
      prey: [['pinky', '핑키', 3], ['fuzzy', '퍼지', 7], ['mouse', '성체 마우스', 16]],
      arboreal: false, startle: 'musk',
      temp: { warm: 30.0, cool: 24.5, humid: 50 },
      iridescence: 0.85, chinFleck: 1
    },
    gtp: {
      id: 'gtp', order: 6,
      name: '그린트리 파이톤', en: 'Green Tree Python (Morelia viridis)',
      tag: '교목성 • 에메랄드 보석',
      desc: '라임 그린 몸에 흰 다이아몬드 점무늬. 나뭇가지 위에 안장처럼 몸을 얹고 턱을 걸치며 쉬어요.',
      tip: '가지 위에 머무는 시간이 길어요. 습도 70~80%와 위쪽 따뜻한 스폿을 유지해 주세요.',
      nickname: '미도리',
      palette: {
        dorsal: '#2fa53c', dorsal2: '#1e7a34', flank: '#57cc3f', belly: '#e4ec9a',
        pattern: '#f2ffd8', pattern2: '#ffe66b', fleck: '#ffffff', outline: '#175e28',
        eyeIris: '#e0b830', tongue: '#12101a'
      },
      head: { type: 'python', len: 1.12, width: 1.4, height: 0.82, brow: true, pits: 'labial', eye: 0.95, pupil: 'slit' },
      body: { girth: 0.019, tailFrac: 0.24, neck: 0.74, taper: 0.5, gloss: 0.18, bump: 0.038, scale: 'keeled' },
      growth: { hatchCm: 28, adultCm: 130, startG: 6, adultG: 450, feedEvery: 540, growthPerShed: 1.085 },
      prey: [['pinky', '핑키', 3], ['fuzzy', '퍼지', 7], ['mouse', '성체 마우스', 20]],
      arboreal: true, startle: 'scoil',
      temp: { warm: 31.0, cool: 25.5, humid: 78 },
      iridescence: 0.15, chinFleck: 0
    },
    img_boa: {
      id: 'img_boa', order: 7,
      name: 'IMG 보아', en: 'IMG Boa (Incomplete Melanistic / IMLE Boa)',
      tag: '지상성 • 무지개 흑빛 근육질',
      desc: '거의 검은 흑화 개체. 빛 각도에 따라 깊은 무지개빛 광택이 번지고, 굵고 힘찬 몸이 매력이에요.',
      tip: '체구가 크게 자라요. 사육장을 넓게 업그레이드해 주고, 식후 소화 시간을 꼭 지켜 주세요.',
      nickname: '옵시디언',
      palette: {
        dorsal: '#0e0d12', dorsal2: '#16141c', flank: '#1a1821', belly: '#2c2832',
        pattern: '#211812', pattern2: '#30231a', fleck: '#3a3350', outline: '#040406',
        eyeIris: '#9aa0a8', tongue: '#14101a'
      },
      head: { type: 'boa', len: 1.12, width: 1.26, height: 0.8, brow: true, pits: 'labial', eye: 0.95, pupil: 'slit' },
      body: { girth: 0.03, tailFrac: 0.16, neck: 0.86, taper: 0.52, gloss: 0.08, bump: 0.026, scale: 'smooth' },
      growth: { hatchCm: 32, adultCm: 140, startG: 20, adultG: 2200, feedEvery: 600, growthPerShed: 1.075 },
      prey: [['fuzzy', '퍼지', 8], ['mouse', '성체 마우스', 24], ['rat', '작은 랫', 50]],
      arboreal: false, startle: 'hiss',
      temp: { warm: 30.5, cool: 25.0, humid: 60 },
      iridescence: 1.0, chinFleck: 0
    }
  };

  BV.SPECIES_LIST = Object.values(BV.SPECIES).sort((a, b) => a.order - b.order);

  BV.palette = function (sp, morphId) {
    const base = Object.assign({}, sp.palette);
    if (sp.morphs && morphId && sp.morphs[morphId] && sp.morphs[morphId].palette) {
      Object.assign(base, sp.morphs[morphId].palette);
    }
    return base;
  };

  BV.morphName = function (sp, morphId) {
    if (sp.morphs) {
      const m = sp.morphs[morphId || 'classic'];
      return m ? m.name : '클래식';
    }
    return null;
  };

  BV.preyForLength = function (sp, lengthCm) {
    // 몸길이에 맞는 먹이 단계
    const p = sp.prey;
    if (lengthCm < (sp.arboreal ? 42 : 45)) return p[0];
    if (lengthCm < (sp.arboreal ? 78 : 82)) return p[1] || p[0];
    return p[2] || p[p.length - 1];
  };

  BV.TANK = {
    S: { id: 'S', name: 'S', label: '소형 (60cm)', W: 6.0, D: 4.2, H: 4.2, maxCm: 45 },
    M: { id: 'M', name: 'M', label: '중형 (90cm)', W: 9.0, D: 5.0, H: 5.2, maxCm: 85 },
    L: { id: 'L', name: 'L', label: '대형 (120cm)', W: 12.0, D: 6.0, H: 6.4, maxCm: 999 }
  };
  BV.tankForLength = function (lengthCm) {
    if (lengthCm < BV.TANK.S.maxCm) return 'S';
    if (lengthCm < BV.TANK.M.maxCm) return 'M';
    return 'L';
  };
})();
