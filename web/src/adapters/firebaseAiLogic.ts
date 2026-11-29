// The only AI adapter: Firebase AI Logic hybrid inference (Gemini Nano on device, Gemini in the cloud). Reused from Nobody Missing.
import type { FirebaseApp } from 'firebase/app';
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceSource, type Part } from 'firebase/ai';
import { forCloud } from '../domain/validate';
import type { InferencePort, InferenceRequest, InferenceResult } from '../ports';

export class FirebaseAiLogicInference implements InferencePort {
  private ai;
  constructor(app: FirebaseApp) { this.ai = getAI(app, { backend: new GoogleAIBackend() }); }

  /** Our own feature-detect (privacy guard): never trust ONLY_ON_DEVICE alone (firebase-js-sdk#10635). */
  async onDeviceStatus(): Promise<string> {
    const LM = (globalThis as any).LanguageModel;
    if (!LM?.availability) return 'no_api';
    try { return await LM.availability({ expectedInputs: [{ type: 'text', languages: ['en', 'es'] }] }); } catch { return 'unavailable'; }
  }

  /** Must run from a user gesture (Setup "Get ready"). Starts the Nano download. */
  async prepareDevice(): Promise<string> {
    const LM = (globalThis as any).LanguageModel;
    if (!LM?.create) return 'no_api';
    try { (await LM.create({ expectedInputs: [{ type: 'text', languages: ['en', 'es'] }] })).destroy?.(); } catch { /* status tells the story */ }
    return this.onDeviceStatus();
  }

  async generate(r: InferenceRequest): Promise<InferenceResult> {
    const maps = r.grounding === 'maps', search = r.grounding === 'search';
    const model = getGenerativeModel(this.ai, {
      mode: r.mode,
      // Grounding tools can't be combined with JSON mode: the router parses + validates the text against the schema.
      inCloudParams: maps
        ? { model: r.model, tools: [{ googleMaps: {} }], toolConfig: r.location ? { retrievalConfig: { latLng: { latitude: r.location.lat, longitude: r.location.lng } } } : undefined }
        : search ? { model: r.model, tools: [{ googleSearch: {} }] }
        : { model: r.model, generationConfig: { responseMimeType: 'application/json', responseJsonSchema: forCloud(r.schema) as Record<string, unknown> } },
      onDeviceParams: {
        createOptions: { expectedInputs: [{ type: 'text', languages: ['en', 'es'] }] },
        promptOptions: { responseConstraint: r.schema },
      },
    } as any);
    let response;
    const prompt = r.text ? `${r.prompt}\n\n${r.text}` : r.prompt;
    try { ({ response } = await model.generateContent(r.image ? [prompt, { inlineData: { mimeType: r.image.mime, data: r.image.data } } as Part] : prompt)); }
    catch (e) {
      // Free (Spark) plan: Google Maps / Search grounding is not included (429). Ask the same model without the
      // tool: a plain answer with no sources, which the app shows as "no sources".
      if ((maps || search) && /\b429\b|quota/i.test(String(e))) return this.generate({ ...r, grounding: undefined });
      throw e;
    }
    const places = response.candidates?.[0]?.groundingMetadata?.groundingChunks?.flatMap((c: any) =>
      c.maps ? [{ title: c.maps.title, uri: c.maps.uri, placeId: c.maps.placeId }] : c.web ? [{ title: c.web.title, uri: c.web.uri }] : []);
    return { raw: response.text(), source: response.inferenceSource === InferenceSource.ON_DEVICE ? 'device' as const : 'cloud' as const, places };
  }
}
