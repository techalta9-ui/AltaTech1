// Hosting provides the public Firebase client configuration for the current project.
const hostingConfig = fetch('/__/firebase/init.json',{cache:'no-store'}).then(r=>r.json()).then(config=>{
  const field = document.getElementById('apiKey');
  if (config.projectId === 'altakiosk-8c685' && config.apiKey && !field.value) {
    field.value = config.apiKey;
    document.getElementById('project').open = false;
  }
  if (config.projectId === 'altakiosk-8c685') {
    return config;
  }
}).catch(()=>{ /* Manual Web API Key entry remains available. */ });
