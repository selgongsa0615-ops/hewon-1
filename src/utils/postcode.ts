export interface DaumPostcodeResult {
  zonecode: string;
  roadAddress: string;
  jibunAddress: string;
  buildingName?: string;
}

interface DaumWindow extends Window {
  daum?: {
    Postcode: new (options: {
      oncomplete: (data: DaumPostcodeResult) => void;
      onclose?: () => void;
    }) => { open: () => void };
  };
}

let scriptPromise: Promise<void> | null = null;

function loadDaumPostcodeScript(): Promise<void> {
  if ((window as DaumWindow).daum?.Postcode) {
    return Promise.resolve();
  }
  if (scriptPromise) {
    return scriptPromise;
  }

  scriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://t1.daumcdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js';
    script.async = true;

    const timer = window.setTimeout(() => {
      scriptPromise = null;
      reject(new Error('TIMEOUT'));
    }, 6000);

    script.onload = () => {
      window.clearTimeout(timer);
      resolve();
    };
    script.onerror = () => {
      window.clearTimeout(timer);
      scriptPromise = null;
      reject(new Error('LOAD_FAILED'));
    };
    document.head.appendChild(script);
  });

  return scriptPromise;
}

export async function openAddressSearch(): Promise<DaumPostcodeResult | null> {
  await loadDaumPostcodeScript();
  const DaumPostcode = (window as DaumWindow).daum?.Postcode;
  if (!DaumPostcode) {
    throw new Error('UNAVAILABLE');
  }

  return new Promise((resolve) => {
    let settled = false;
    new DaumPostcode({
      oncomplete: (data) => {
        if (!settled) {
          settled = true;
          resolve(data);
        }
      },
      onclose: () => {
        if (!settled) {
          settled = true;
          resolve(null);
        }
      },
    }).open();
  });
}
