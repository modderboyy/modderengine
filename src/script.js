console.log("✅ ModderEngine Secure Runtime Active");

// Tugma bosilganda ishlaydigan funksiya
async function testSecureApi() {
    const resultBox = document.getElementById('api-result');
    const btn = document.getElementById('load-btn');
    
    btn.innerText = "🔒 Encrypting & Fetching...";
    btn.disabled = true;

    try {
        // Biz aslida tashqi URL ga so'rov yuboramiz
        // Lekin Engine buni ushlab, /secure/get-user-data ga shifrlab yuboradi
        const response = await fetch('https://jsonplaceholder.typicode.com/users/1');
        
        // Natija shifrlangan holda keladi va avtomatik ochiladi
        const data = await response.json();
        
        resultBox.innerHTML = `
            <h3>🔓 Decrypted Data:</h3>
            <pre>${JSON.stringify(data, null, 2)}</pre>
            <p style="color: green; font-size: 12px;">(So'rov Network tabda shifrlangan holda ko'rindi)</p>
        `;
    } catch (error) {
        console.error(error);
        resultBox.innerHTML = `<p style="color: red;">Xatolik yuz berdi!</p>`;
    } finally {
        btn.innerText = "Test Secure API";
        btn.disabled = false;
    }
}