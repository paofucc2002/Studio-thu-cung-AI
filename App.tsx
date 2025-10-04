
import React, { useState, useCallback, useMemo } from 'react';
import type { AspectRatio, UploadedImage } from './types';
import { generateStudioImage } from './services/geminiService';

// --- Helper Functions ---
const fileToUploadedImage = (file: File): Promise<UploadedImage> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result !== 'string') {
        return reject(new Error('Failed to read file as base64 string.'));
      }
      const base64 = reader.result.split(',')[1];
      if (!base64) {
        return reject(new Error('Failed to extract base64 data from file.'));
      }
      resolve({ base64, mimeType: file.type });
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
};

// --- SVG Icon Component ---
const UploadIcon: React.FC = () => (
  <svg xmlns="http://www.w3.org/2000/svg" className="h-12 w-12 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
  </svg>
);

// --- ImageUploader Component (defined inside App for co-location) ---
interface ImageUploaderProps {
  id: string;
  onUpload: (id: string, image: UploadedImage | null, previewUrl: string | null) => void;
  previewUrl: string | null;
}

const ImageUploader: React.FC<ImageUploaderProps> = ({ id, onUpload, previewUrl }) => {
  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      try {
        const uploadedImage = await fileToUploadedImage(file);
        const objectUrl = URL.createObjectURL(file);
        onUpload(id, uploadedImage, objectUrl);
      } catch (error) {
        console.error("Error converting file:", error);
        onUpload(id, null, null);
      }
    }
    event.target.value = ''; // Reset input to allow re-uploading the same file
  };

  const handleRemove = () => {
    onUpload(id, null, null);
  };

  return (
    <div className="w-full aspect-square bg-green-50/50 rounded-lg border-2 border-dashed border-green-300 flex items-center justify-center relative overflow-hidden transition-all duration-300 hover:border-green-500 hover:bg-green-100/50">
      <input
        type="file"
        id={`upload-${id}`}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
        accept="image/png, image/jpeg"
        onChange={handleFileChange}
      />
      {previewUrl ? (
        <>
          <img src={previewUrl} alt="Preview" className="w-full h-full object-cover" />
          <button
            onClick={handleRemove}
            className="absolute top-2 right-2 bg-black bg-opacity-50 text-white rounded-full p-1.5 hover:bg-opacity-75 transition-colors"
            aria-label="Remove image"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </>
      ) : (
        <label htmlFor={`upload-${id}`} className="flex flex-col items-center cursor-pointer text-center p-4">
          <UploadIcon />
          <span className="mt-2 text-sm text-gray-500">Tải ảnh lên</span>
        </label>
      )}
    </div>
  );
};

// --- AspectRatioSelector Component (defined inside App for co-location) ---
interface AspectRatioSelectorProps {
  selectedRatio: AspectRatio;
  onRatioChange: (ratio: AspectRatio) => void;
}

const AspectRatioSelector: React.FC<AspectRatioSelectorProps> = ({ selectedRatio, onRatioChange }) => {
  const ratios: AspectRatio[] = ['1:1', '16:9', '9:16'];
  return (
    <div className="flex flex-col items-center">
      <h3 className="text-lg font-medium text-green-800 mb-3">Tỷ Lệ Khung Hình</h3>
      <div className="flex space-x-3 bg-green-100 p-1 rounded-full">
        {ratios.map((ratio) => (
          <button
            key={ratio}
            onClick={() => onRatioChange(ratio)}
            className={`px-6 py-2 rounded-full text-sm font-semibold transition-all duration-200 ${
              selectedRatio === ratio
                ? 'bg-green-600 text-white shadow'
                : 'bg-transparent text-green-700 hover:bg-green-200'
            }`}
          >
            {ratio}
          </button>
        ))}
      </div>
    </div>
  );
};


// --- Main App Component ---
export default function App() {
  const [images, setImages] = useState<Record<string, UploadedImage | null>>({});
  const [previews, setPreviews] = useState<Record<string, string | null>>({});
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('1:1');
  const [isLoading, setIsLoading] = useState(false);
  const [generatedImage, setGeneratedImage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleUpload = useCallback((id: string, image: UploadedImage | null, previewUrl: string | null) => {
    setImages(prev => ({ ...prev, [id]: image }));
    setPreviews(prev => {
      // Revoke old object URL to prevent memory leaks
      if (prev[id]) {
        URL.revokeObjectURL(prev[id] as string);
      }
      return { ...prev, [id]: previewUrl };
    });
  }, []);

  const petImagesCount = useMemo(() => Object.keys(images).filter(k => k.startsWith('pet') && images[k]).length, [images]);
  const ownerImagesCount = useMemo(() => Object.keys(images).filter(k => k.startsWith('owner') && images[k]).length, [images]);
  const canGenerate = petImagesCount > 0 && !isLoading;

  const handleGenerate = async () => {
    if (!canGenerate) return;

    setIsLoading(true);
    setGeneratedImage(null);
    setError(null);

    const uploadedImages = Object.values(images).filter((img): img is UploadedImage => img !== null);
    
    let prompt = `Sử dụng các đối tượng từ những hình ảnh được cung cấp, hãy tạo ra một bức ảnh mới, duy nhất, chất lượng cao, chụp tại studio chuyên nghiệp với ánh sáng đẹp và dịu mắt. `;

    if (petImagesCount > 0 && ownerImagesCount > 0) {
        prompt += `Bức ảnh cần có ${petImagesCount} thú cưng và ${ownerImagesCount} chủ nhân đang vui vẻ tạo dáng cùng nhau. `;
    } else if (petImagesCount > 0) {
        prompt += `Bức ảnh cần có ${petImagesCount} thú cưng đang tạo dáng một cách thanh lịch. `;
    }
    prompt += `Tất cả mọi người và thú cưng đều nhìn về phía máy ảnh. Hậu cảnh là một phông nền studio trơn, trung tính màu xám nhạt. Bức ảnh cuối cùng phải là một bức chân dung gắn kết, chân thực và ấm áp.`;

    try {
      const resultBase64 = await generateStudioImage(uploadedImages, prompt);
      setGeneratedImage(`data:image/png;base64,${resultBase64}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đã xảy ra lỗi không xác định.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-green-50 font-sans text-gray-800">
      <main className="container mx-auto p-4 md:p-8">
        <header className="text-center mb-8">
          <h1 className="text-4xl md:text-5xl font-bold text-green-800">AI Studio Thú Cưng</h1>
          <p className="text-green-600 mt-2 text-lg">Biến những khoảnh khắc thành kiệt tác nghệ thuật</p>
        </header>

        <div className="max-w-6xl mx-auto bg-white p-6 md:p-8 rounded-2xl shadow-lg border border-green-200">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {/* Image Upload Section */}
            <div className="grid grid-cols-2 gap-4">
              <div className="col-span-2 text-center">
                <h2 className="text-2xl font-semibold text-green-700 mb-4">1. Tải ảnh lên</h2>
              </div>
              <div>
                <h3 className="text-center font-medium text-gray-600 mb-2">Thú cưng</h3>
                <ImageUploader id="pet1" onUpload={handleUpload} previewUrl={previews.pet1 || null} />
              </div>
              <div>
                <h3 className="text-center font-medium text-gray-600 mb-2">Chủ nhân</h3>
                 <ImageUploader id="owner1" onUpload={handleUpload} previewUrl={previews.owner1 || null} />
              </div>
               <div>
                <h3 className="text-center font-medium text-gray-600 mb-2">Thú cưng 2 (tùy chọn)</h3>
                <ImageUploader id="pet2" onUpload={handleUpload} previewUrl={previews.pet2 || null} />
              </div>
               <div>
                <h3 className="text-center font-medium text-gray-600 mb-2">Chủ nhân 2 (tùy chọn)</h3>
                <ImageUploader id="owner2" onUpload={handleUpload} previewUrl={previews.owner2 || null} />
              </div>
            </div>

            {/* Generation and Result Section */}
            <div className="flex flex-col justify-between">
                <div>
                    <h2 className="text-2xl font-semibold text-green-700 mb-4 text-center">2. Tùy chỉnh & Tạo</h2>
                     <div className="mb-6">
                        <AspectRatioSelector selectedRatio={aspectRatio} onRatioChange={setAspectRatio} />
                        <p className="text-xs text-center text-gray-400 mt-2">Gợi ý cho AI về tỷ lệ ảnh mong muốn.</p>
                     </div>
                      <button
                        onClick={handleGenerate}
                        disabled={!canGenerate}
                        className="w-full bg-green-600 text-white font-bold py-4 px-4 rounded-xl text-lg hover:bg-green-700 transition-all duration-300 disabled:bg-gray-400 disabled:cursor-not-allowed flex items-center justify-center space-x-2 shadow-md hover:shadow-lg disabled:shadow-none transform hover:-translate-y-1"
                      >
                         {isLoading && <svg className="animate-spin h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>}
                         <span>{isLoading ? 'Đang tạo hình...' : 'Tạo Hình'}</span>
                      </button>
                      {!canGenerate && !isLoading && <p className="text-center text-sm text-red-500 mt-2">Vui lòng tải lên ít nhất một ảnh thú cưng.</p>}
                </div>
                 <div className="mt-6 aspect-square w-full bg-gray-100 rounded-lg flex items-center justify-center border border-gray-200">
                    {isLoading && <div className="text-center text-gray-500">
                      <svg className="animate-spin h-10 w-10 text-green-600 mx-auto" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                      <p className="mt-2">AI đang sáng tạo...</p>
                    </div>}
                    {error && <p className="text-red-500 text-center p-4">{error}</p>}
                    {generatedImage && <img src={generatedImage} alt="Generated by AI" className="w-full h-full object-contain rounded-lg" />}
                    {!isLoading && !error && !generatedImage && <p className="text-gray-400 text-center p-4">Kết quả sẽ hiển thị ở đây</p>}
                 </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
