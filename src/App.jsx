import React, { useState } from 'react';
import Header from './Header';
import ContentForm from './ContentForm';
import OutputStream from './OutputStream';
import SchedulerModal from './SchedulerModal';

function App() {
  const [rawThoughts, setRawThoughts] = useState('');
  const [selectedPlatforms, setSelectedPlatforms] = useState([]);
  const [wordCount, setWordCount] = useState('medium');
  const [isProcessing, setIsProcessing] = useState(false);
  const [generatedContent, setGeneratedContent] = useState(null);
  const [isSchedulerOpen, setIsSchedulerOpen] = useState(false);

  const generateContent = async () => {
      if (!rawThoughts.trim()) {
          alert('Please type or paste your thoughts into the box first!');
          return;
      }
      if (selectedPlatforms.length === 0) {
          alert('Please choose at least one target social media platform.');
          return;
      }

      setIsProcessing(true);
      setGeneratedContent(null);

      try {
          const response = await fetch('http://localhost:5000/api/repurpose', {
              method: 'POST',
              headers: {
                  'Content-Type': 'application/json'
              },
              body: JSON.stringify({
                  rawThoughts: rawThoughts.trim(),
                  platforms: selectedPlatforms,
                  wordCount: wordCount
              })
          });

          if (!response.ok) {
              throw new Error('Network response was not ok');
          }

          const data = await response.json();
          setGeneratedContent(data);
      } catch (error) {
          console.error("Failed to fetch:", error);
          alert("Failed to connect to the server. Is it running?");
      } finally {
          setIsProcessing(false);
      }
  };

  return (
    <div className="bg-slate-50 text-slate-800 font-sans min-h-screen flex flex-col">
      <Header onOpenScheduler={() => setIsSchedulerOpen(true)} />
      <main className="flex-grow container mx-auto px-4 py-8 max-w-6xl">
        <div className="text-center mb-8">
            <h2 className="text-3xl font-extrabold text-slate-900 mb-2">Turn Brain Dumps into Polished Social Content</h2>
            <p className="text-slate-600">Type your unstructured thoughts freely. Our AI engine will fix grammar, improve your writing, and tailor your content for each platform.</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <ContentForm 
            rawThoughts={rawThoughts}
            setRawThoughts={setRawThoughts}
            selectedPlatforms={selectedPlatforms}
            setSelectedPlatforms={setSelectedPlatforms}
            wordCount={wordCount}
            setWordCount={setWordCount}
            onGenerate={generateContent}
          />
          <OutputStream 
            isProcessing={isProcessing}
            generatedContent={generatedContent}
            selectedPlatforms={selectedPlatforms}
            onOpenScheduler={() => setIsSchedulerOpen(true)}
          />
        </div>
      </main>
      
      {isSchedulerOpen && (
        <SchedulerModal onClose={() => setIsSchedulerOpen(false)} />
      )}

      <footer className="text-center py-4 text-xs text-slate-400 border-t border-slate-100">
        AI Content Repurposer &copy; 2026. Built with Clean AI Formatting Engine.
      </footer>
    </div>
  );
}

export default App;
